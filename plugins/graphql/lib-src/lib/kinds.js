// Generic "Run" and "Check" logic for each kind of lesson:
//   client  - learner writes a GraphQL operation against the ready-made blog API
//   sdl     - learner writes schema SDL only (resolvers are provided)
//   server  - learner writes JavaScript: typeDefs + resolvers (+ createContext ...)
//   custom  - the lesson spec has its own run/check
import { parse, buildSchema, Kind } from 'graphql';
import { makeExecutableSchema } from '@graphql-tools/schema';
import { createBlogServer } from './blog.js';
import { createDb } from './db.js';
import { makeYoga, httpRun } from './exec.js';
import { buildLearnerServer, authContext } from './learner.js';
import { createTester, expect, firstDiff, errorList, Fail } from './tester.js';

function parseVariables(text) {
  if (text == null || (typeof text === 'string' && !text.trim())) return undefined;
  if (typeof text === 'object') return text;
  return JSON.parse(text);
}

function operationsOf(query) {
  try {
    return parse(query).definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION);
  } catch {
    return null;
  }
}

/** Runs a client operation against a FRESH blog server. Several named operations run one by one. */
async function runOnBlog(query, variables) {
  const { yoga, db } = createBlogServer();
  const ops = operationsOf(query);
  if (ops && ops.length > 1 && ops.every((o) => o.name)) {
    const out = [];
    for (const op of ops) {
      const r = await httpRun(yoga, db, { query, variables, operationName: op.name.value });
      out.push({ ...r, operationName: op.name.value });
    }
    return out;
  }
  return [await httpRun(yoga, db, { query, variables })];
}

const requestBlock = (title, r, extra = {}) => ({
  type: 'request', title, status: r.status, body: r.body, trips: r.trips ?? [], serverLog: r.serverLog ?? [], ...extra,
});

// ---------------- CLIENT ----------------
async function runClient(lesson, spec, code, variablesText) {
  let variables;
  try { variables = parseVariables(variablesText ?? lesson.variables); } catch (e) {
    return [{ type: 'text', tone: 'error', text: `Your variables are not valid JSON: ${e.message}` }];
  }
  const results = await runOnBlog(code, variables);
  return results.map((r) => requestBlock(r.operationName ? `Operation ${r.operationName}` : 'Response', r, { variables }));
}

const normErrors = (r) => errorList(r).map((e) => ({ message: e.message, path: e.path ?? null, code: e.extensions?.code ?? null }));

async function checkClient(lesson, spec, code) {
  const t = createTester();
  let doc;
  try { doc = parse(code); } catch (e) {
    t.fail('Your operation is valid GraphQL', `Syntax error: ${e.message}`);
    return t.results;
  }
  t.pass('Your operation is valid GraphQL');
  for (const rule of spec.ast ?? []) {
    await t.test(rule.name, () => {
      const msg = rule.test(doc, code);
      if (msg) throw new Fail(msg);
    });
  }
  const cases = spec.cases ?? [{ name: 'It returns the expected data', variables: lesson.variables ? JSON.parse(lesson.variables) : undefined }];
  for (const c of cases) {
    await t.test(c.name, async () => {
      const [mine] = (await runOnBlog(code, c.variables)).filter((r) => !c.operationName || r.operationName === c.operationName);
      const [exp] = (await runOnBlog(lesson.solution, c.variables)).filter((r) => !c.operationName || r.operationName === c.operationName);
      if (!mine) throw new Fail(`Could not find an operation named "${c.operationName}" in your document.`);
      if (mine.status !== 200) throw new Fail(`The server rejected your operation (HTTP ${mine.status}): ${errorList(mine).map((e) => e.message).join(' | ')}`);
      if (spec.compare === 'body') {
        const d = firstDiff(exp.body.data, mine.body.data) ?? firstDiff(normErrors(exp), normErrors(mine), 'errors');
        if (d) throw new Fail(d);
        return;
      }
      if (errorList(mine).length && !errorList(exp).length) {
        throw new Fail(`The response has errors: ${errorList(mine).map((e) => e.message).join(' | ')}`);
      }
      const d = firstDiff(exp.body.data, mine.body.data);
      if (d) throw new Fail(d + (c.variables ? `\n  (variables used: ${JSON.stringify(c.variables)})` : ''));
    });
  }
  return t.results;
}

// ---------------- SDL ----------------
function buildFromSdl(code, spec) {
  try {
    return makeExecutableSchema({
      typeDefs: code,
      resolvers: spec.resolvers ?? {},
      resolverValidationOptions: { requireResolversToMatchSchema: 'ignore' },
    });
  } catch (e) {
    const err = new Error(`Your SDL could not be built: ${e.message}`);
    err.isLearner = true;
    throw err;
  }
}

async function runSdl(lesson, spec, code) {
  let schema;
  try { schema = buildFromSdl(code, spec); } catch (e) { return [{ type: 'text', tone: 'error', text: e.message }]; }
  const db = createDb();
  const yoga = makeYoga({ schema, context: () => ({ db }) });
  const blocks = [{ type: 'text', tone: 'ok', text: 'Your schema built without errors.' }];
  for (const q of spec.tryIt ?? []) blocks.push(requestBlock(q.title, await httpRun(yoga, db, q), { query: q.query }));
  return blocks;
}

async function checkSdl(lesson, spec, code) {
  const t = createTester();
  let schema;
  try { buildSchema(code); schema = buildFromSdl(code, spec); } catch (e) {
    t.fail('Your SDL is valid', e.message.startsWith('Your SDL') ? e.message : `Your SDL is not valid: ${e.message}`);
    return t.results;
  }
  t.pass('Your SDL is valid');
  for (const [where, want] of Object.entries(spec.fields ?? {})) {
    await t.test(`${where} has type ${want.type}`, () => {
      const [typeName, fieldName] = where.split('.');
      const type = schema.getType(typeName);
      if (!type) throw new Fail(`There is no type named "${typeName}". Check the spelling (names are case-sensitive).`);
      const field = type.getFields?.()[fieldName];
      if (!field) throw new Fail(`Type ${typeName} has no field "${fieldName}".`);
      const got = String(field.type);
      if (got !== want.type) throw new Fail(`${where} should be ${want.type} (${want.why}), but you wrote ${got}.`);
    });
  }
  if (spec.extra) await spec.extra(t, schema);
  return t.results;
}

// ---------------- SERVER ----------------
function buildServer(code, spec, logs) {
  return buildLearnerServer(code, {
    names: spec.names ?? [],
    plugins: spec.plugins ? spec.plugins() : [],
    logs,
    baseContext: spec.auth ? authContext : undefined,
  });
}

async function runServer(lesson, spec, code) {
  const logs = [];
  let server;
  try { server = buildServer(code, spec, logs); } catch (e) {
    return [{ type: 'text', tone: 'error', text: e.isLearner ? e.message : `Error: ${e.message}` }, ...logBlock(logs)];
  }
  const blocks = [];
  if (spec.runExtra) blocks.push(...(await spec.runExtra(server)));
  for (const q of spec.tryIt ?? []) {
    const r = await server.run(q.query, { variables: q.variables, headers: q.headers });
    blocks.push(requestBlock(q.title, r, { query: q.query, variables: q.variables, headers: q.headers }));
  }
  return [...blocks, ...logBlock(logs)];
}

function logBlock(logs) {
  return logs.length ? [{ type: 'logs', lines: logs.slice(0, 200) }] : [];
}

async function checkServer(lesson, spec, code) {
  const t = createTester();
  let first;
  try { first = buildServer(code, spec, []); } catch (e) {
    t.fail('Your code builds a GraphQL schema', e.isLearner ? e.message : `Error: ${e.message}`);
    return t.results;
  }
  t.pass('Your code builds a GraphQL schema');
  // Each check gets a NEW server (fresh database) by calling build().
  const h = { first, expect, build: () => buildServer(code, spec, []) };
  await spec.check(t, h);
  return t.results;
}

// ---------------- dispatch ----------------
export async function runLesson(lesson, spec, code, variablesText) {
  if (spec.run) return spec.run(code, { lesson });
  switch (lesson.kind) {
    case 'client': return runClient(lesson, spec, code, variablesText);
    case 'sdl': return runSdl(lesson, spec, code);
    case 'server': return runServer(lesson, spec, code);
    default: return [{ type: 'text', tone: 'info', text: 'This is a reading lesson. There is nothing to run.' }];
  }
}

export async function checkLesson(lesson, spec, code) {
  if (spec.check && lesson.kind === 'custom') return spec.check(code, { lesson, createTester, expect });
  switch (lesson.kind) {
    case 'client': return checkClient(lesson, spec, code);
    case 'sdl': return checkSdl(lesson, spec, code);
    case 'server': return checkServer(lesson, spec, code);
    default: return [];
  }
}
