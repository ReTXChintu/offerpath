// Loads the learner's JavaScript code and turns it into a running GraphQL server.
import vm from 'node:vm';
import { inspect } from 'node:util';
import { GraphQLError } from 'graphql';
import { makeExecutableSchema } from '@graphql-tools/schema';
import DataLoader from 'dataloader';
import { createDb } from './db.js';
import { makeYoga, httpRun } from './exec.js';

export const toCursor = (id) => Buffer.from(`cursor:${id}`).toString('base64');
export const fromCursor = (cursor) => Buffer.from(String(cursor), 'base64').toString('utf8').replace(/^cursor:/, '');

/** Finds "your-code.js:LINE" in a stack trace. */
export function lineOf(err) {
  const m = /your-code\.js:(\d+)/.exec(err?.stack ?? '');
  return m ? Number(m[1]) : null;
}

export function describeError(err) {
  const line = lineOf(err);
  return `${err?.name ?? 'Error'}: ${err?.message ?? String(err)}${line ? ` (your code, line ${line})` : ''}`;
}

export function makeConsole(logs) {
  const fmt = (args) => args.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 4, breakLength: 100 }))).join(' ');
  const push = (level) => (...args) => logs.push((level ? `[${level}] ` : '') + fmt(args));
  return { log: push(''), info: push(''), warn: push('warn'), error: push('error'), debug: push('') };
}

/**
 * Runs the learner's code once and returns the names it declared.
 * The code is wrapped in a function, so `const typeDefs = ...` at the top level works.
 */
export function loadCode(code, scope, names) {
  const params = Object.keys(scope);
  const ret = names.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ');
  // Keep the learner code starting on line 1 so error line numbers match the editor.
  const src = `(function (${params.join(', ')}) {${code}\n;return { ${ret} };\n})`;
  let script;
  try {
    script = new vm.Script(src, { filename: 'your-code.js' });
  } catch (err) {
    const line = lineOf(err);
    const lines = code.split('\n').length;
    const where = !line ? '' : line > lines ? ' near the end of your code (a missing } or ) ?)' : ` on line ${line}`;
    const e = new Error(`Your code has a syntax error${where}: ${err.message}`);
    e.isLearner = true;
    throw e;
  }
  const fn = script.runInThisContext();
  try {
    return fn(...params.map((p) => scope[p]));
  } catch (err) {
    const e = new Error(`Your code threw an error while loading: ${describeError(err)}`);
    e.isLearner = true;
    throw e;
  }
}

/**
 * Builds a GraphQL server from learner code that declares typeDefs + resolvers
 * (and optionally createContext). Returns { run, db, mod, logs, serverLog }.
 * Throws an Error with isLearner=true and a friendly message if it cannot build.
 */
export function buildLearnerServer(code, { names = [], plugins = [], logs = [], baseContext } = {}) {
  const db = createDb();
  const serverLog = [];
  const scope = { db, GraphQLError, DataLoader, toCursor, fromCursor, console: makeConsole(logs) };
  const mod = loadCode(code, scope, ['typeDefs', 'resolvers', 'createContext', ...names]);
  if (typeof mod.typeDefs !== 'string' || !mod.typeDefs.trim()) {
    const e = new Error('Your code must declare `typeDefs` as a string with your schema (SDL). Example: const typeDefs = `type Query { hello: String }`;');
    e.isLearner = true;
    throw e;
  }
  let schema;
  try {
    schema = makeExecutableSchema({ typeDefs: mod.typeDefs, resolvers: mod.resolvers ?? {} });
  } catch (err) {
    const e = new Error(`Could not build a schema from your typeDefs + resolvers: ${err.message}`);
    e.isLearner = true;
    throw e;
  }
  const context = async ({ request }) => {
    const base = baseContext ? baseContext({ request, db }) : {};
    if (typeof mod.createContext === 'function') {
      const own = await mod.createContext({ request, db });
      return { db, ...base, ...(own ?? {}) };
    }
    return { db, ...base };
  };
  const yoga = makeYoga({
    schema,
    context,
    plugins,
    onMasked: (err) => serverLog.push(describeError(err)),
  });
  const run = async (query, opts = {}) => {
    const before = serverLog.length;
    const r = await httpRun(yoga, db, { query, ...opts });
    r.serverLog = serverLog.slice(before);
    return r;
  };
  return { run, db, mod, logs, serverLog, schema, yoga };
}

/** Context that most server lessons get for free: db + the user from "Authorization: Bearer <token>". */
export function authContext({ request, db }) {
  const header = request.headers.get('authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '');
  const session = token ? db.raw.sessions.find((s) => s.token === token) : null;
  return { currentUser: session ? db.raw.users.find((u) => u.id === session.userId) ?? null : null };
}
