// The MongoDB plugin's check harness, run by Offerpath's Node helper in a
// child process per check (docs/learn.md, "Node plugins").
//
// The learner's code is an ES module that exports functions taking `db` (a
// driver Db) or a Mongoose connection. Each run gets its own database on the
// shared in-memory replica set (services.mjs), seeded with the sample shop
// (seed.mjs), and drops it at the end.
//
// The step's checks.js is a real ES module run here, in Node:
//
//   export default async function check(ctx, t) {
//     const mod = await ctx.load(['cheapBooks']);       // a red "Your code loads" line ends the check
//     const rows = await ctx.call('cheapBooks runs', () => mod.cheapBooks(ctx.db));
//     t.equal(rows.length, 5, 'Five books');
//   }
//
// t: ok, pass, fail, info, equal (deep, after ObjectIds and Dates become text), eq, verdict.
// ctx: code, step, workDir, db, client, ObjectId, mongoose, connection(), load(names),
//      call(label, fn), explain(coll, filter, options), indexes(coll), output(title, value),
//      logs(), uses(re), codeOnly.
import { writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { seed } from './seed.mjs';

const CHECK_TIMEOUT_MS = 25_000;
const CALL_TIMEOUT_MS = 10_000;

let mongodb;
let client;
let db;
let dbName;
let mongoUri;
const logs = [];
const secrets = [];

/** Connects and seeds this run's own database before the time limit starts. */
export async function prepare({ services, workDir }) {
  mongoUri = services?.mongoUri;
  if (!mongoUri) throw new Error('The in-memory MongoDB did not start.');
  mongodb = await import('mongodb');
  // monitorCommands: checks can count the commands a function sends (one round trip, N+1).
  client = new mongodb.MongoClient(mongoUri, { serverSelectionTimeoutMS: 10_000, monitorCommands: true });
  await client.connect();
  dbName = `learn_${basename(workDir).replace(/[^a-z0-9]/gi, '')}`.slice(0, 60);
  db = client.db(dbName);
  await seed(db);
  secrets.push(mongoUri, workDir, process.env.OFFERPATH_PLUGIN_ROOT ?? '', dbName);
}

/** Removes paths, the server address and the database name from text we show. */
function hide(text) {
  let s = String(text ?? '');
  for (const secret of secrets.filter(Boolean).sort((a, b) => b.length - a.length)) {
    for (const form of new Set([secret, secret.split('\\').join('/')])) s = s.split(form).join('…');
  }
  return s.replace(/mongodb:\/\/[^\s'"]+/g, 'mongodb://…');
}

const LEARNER = /learner-code\.mjs(?:\?v=\d+)?:(\d+)/;

/** One readable line for an error, with "(your code, line N)" when it came from the learner's file. */
function describe(err) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  let msg = err.message;
  if (err.name && err.name !== 'Error' && !msg.startsWith(err.name)) msg = `${err.name}: ${msg}`;
  if (err.code !== undefined && typeof err.code === 'number' && err.codeName)
    msg += ` (code ${err.code}, ${err.codeName})`;
  const m = LEARNER.exec(err.stack ?? '');
  return hide(m ? `${msg} (your code, line ${m[1]})` : msg);
}

/** ObjectIds, Dates and Decimals as text, so values compare and print plainly. */
export function plain(v, seen = new WeakSet()) {
  if (v === null || typeof v !== 'object') return v;
  if (v._bsontype === 'ObjectId' || v._bsontype === 'ObjectID') return `ObjectId("${v.toHexString()}")`;
  if (v._bsontype === 'Decimal128') return Number(v.toString());
  if (v instanceof Date) return isNaN(v) ? 'Invalid Date' : v.toISOString();
  if (seen.has(v)) return '[circular]';
  seen.add(v);
  if (typeof v.toObject === 'function' && v.$__ !== undefined) v = v.toObject();
  if (Array.isArray(v)) return v.map((x) => plain(x, seen));
  const out = {};
  for (const k of Object.keys(v)) out[k] = plain(v[k], seen);
  return out;
}

function show(v) {
  const s = inspect(plain(v), { depth: 5, breakLength: Infinity, maxArrayLength: 12 });
  return hide(s.length > 400 ? s.slice(0, 397) + '...' : s);
}

class Stop extends Error {}

function makeTester() {
  const results = [];
  const add = (r) => {
    results.push({ id: `check-${results.length + 1}`, ...r });
    return r.ok;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(plain(actual), plain(expected))
      ? add({ label, ok: true })
      : add({
          label,
          ok: false,
          expected: show(expected),
          got: show(actual),
          message: hide(failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.`),
        });
  return {
    results,
    ok: (cond, label, failMessage) =>
      add(cond ? { label, ok: true } : { label, ok: false, message: hide(failMessage ?? label) }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: hide(message ?? label) }),
    info: (label, info) => add({ label, ok: true, info: hide(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(
        v && v.ok
          ? { label, ok: true, ...(v.message ? { message: v.message } : {}) }
          : { label, ok: false, message: hide((v && v.message) || 'The check failed.') },
      ),
  };
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Stop(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** The learner's code without comments and strings, to look for a word in the code itself. */
export function codeOnly(code) {
  return String(code)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/`(?:\\[\s\S]|[^\\`])*`/g, '``')
    .replace(/'(?:\\.|[^\\'\n])*'/g, "''")
    .replace(/"(?:\\.|[^\\"\n])*"/g, '""');
}

/** The stages of a winning plan, outermost first (classic and slot-based explain output). */
function planStages(explain) {
  const qp =
    explain?.queryPlanner ??
    explain?.stages?.[0]?.$cursor?.queryPlanner ??
    explain?.shards?.[Object.keys(explain.shards)[0]]?.queryPlanner;
  const wp = qp?.winningPlan;
  const root = wp?.queryPlan ?? wp;
  const stages = [];
  const indexes = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.stage) stages.push(node.stage);
    if (node.indexName) indexes.push(node.indexName);
    walk(node.inputStage);
    for (const n of node.inputStages ?? []) walk(n);
    walk(node.outerStage);
    walk(node.innerStage);
  };
  walk(root);
  return { stages, indexes };
}

function explainSummary(raw) {
  const { stages, indexes } = planStages(raw);
  const es = raw?.executionStats ?? raw?.stages?.[0]?.$cursor?.executionStats ?? {};
  return {
    stages,
    index: indexes[0] ?? null,
    nReturned: es.nReturned ?? 0,
    docsExamined: es.totalDocsExamined ?? 0,
    keysExamined: es.totalKeysExamined ?? 0,
    sortInMemory: stages.includes('SORT'),
    collscan: stages.includes('COLLSCAN'),
    ixscan: stages.includes('IXSCAN') || stages.includes('EXPRESS_IXSCAN'),
    /** One line for an info check: "IXSCAN (city_1_createdAt_-1): 25 returned, 25 docs examined". */
    line: `${stages.join(' ← ')}${indexes[0] ? ` (index ${indexes[0]})` : ''}: ${es.nReturned ?? 0} returned, ${es.totalKeysExamined ?? 0} keys and ${es.totalDocsExamined ?? 0} documents examined`,
    raw,
  };
}

/** Runs the step's checks, then drops this run's database. */
export async function check({ step, code, workDir }) {
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) => {
      const line = args
        .map((a) => (typeof a === 'string' ? a : a instanceof Error ? describe(a) : show(a)))
        .join(' ');
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + hide(line));
      if (logs.length > 300) logs.shift();
    };
  }
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describe(err)}. Is an await missing?`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed: ${describe(err)}`;
  });

  const codeFile = join(workDir, 'learner-code.mjs');
  writeFileSync(codeFile, code);
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default async () => {};');

  const t = makeTester();
  const output = [];
  const connections = [];
  let version = 0;
  const mongoose = await import('mongoose');

  const ctx = {
    code,
    step,
    workDir,
    db,
    client,
    ObjectId: mongodb.ObjectId,
    mongoose: mongoose.default ?? mongoose,
    codeOnly: codeOnly(code),
    uses: (re) => re.test(codeOnly(code)),
    logs: () => [...logs],
    plain,
    show,
    /** Imports the learner's module fresh; a load error or a missing export ends the check. */
    async load(names = []) {
      version += 1;
      let mod;
      try {
        mod = await import(`${pathToFileURL(codeFile).href}?v=${version}`);
      } catch (err) {
        t.fail('Your code loads', describe(err));
        throw new Stop();
      }
      for (const n of names) {
        if (typeof mod[n] !== 'function') {
          t.fail(
            `\`${n}\` is exported`,
            mod[n] === undefined
              ? `Keep \`export\` and the name \`${n}\`: the checks call it. Did you rename or delete it?`
              : `\`${n}\` should be a function, but it is ${show(mod[n])}.`,
          );
          throw new Stop();
        }
      }
      return mod;
    },
    /** Awaits fn(); on a throw or a hang, one red line with `label`, and the check ends. */
    async call(label, fn, ms = CALL_TIMEOUT_MS) {
      try {
        return await withTimeout(
          Promise.resolve().then(fn),
          ms,
          `It did not finish in ${ms / 1000} seconds. Is an await missing, or a cursor never read (toArray)?`,
        );
      } catch (err) {
        t.fail(label, err instanceof Stop ? err.message : `It threw: ${describe(err)}`);
        throw new Stop();
      }
    },
    /** Like call(), but returns the error (or null) instead of ending the check. */
    async attempt(fn, ms = CALL_TIMEOUT_MS) {
      try {
        const value = await withTimeout(Promise.resolve().then(fn), ms, 'It did not finish in time.');
        return { value, error: null };
      } catch (error) {
        return { value: undefined, error, message: describe(error) };
      }
    },
    /** A fresh Mongoose connection to this run's database (closed at the end). */
    async connection() {
      const m = ctx.mongoose;
      const conn = m.createConnection(mongoUri, { dbName, serverSelectionTimeoutMS: 10_000 });
      connections.push(conn);
      await conn.asPromise();
      return conn;
    },
    /** find(filter).sort().explain('executionStats'), summed up: stages, index, docs examined. */
    async explain(collection, filter = {}, { sort, projection, limit, hint } = {}) {
      let cursor = db.collection(collection).find(filter, projection ? { projection } : {});
      if (sort) cursor = cursor.sort(sort);
      if (limit) cursor = cursor.limit(limit);
      if (hint) cursor = cursor.hint(hint);
      return explainSummary(await cursor.explain('executionStats'));
    },
    /** Sums up an explain document the learner's code returned. */
    summarize: explainSummary,
    /** The collection's indexes as { name, key, unique?, expireAfterSeconds?, … }. */
    async indexes(collection) {
      try {
        return await db.collection(collection).indexes();
      } catch {
        return [];
      }
    },
    output(title, value) {
      output.push({ type: 'json', title, value: plain(value) });
    },
  };

  try {
    const { default: run } = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
    await withTimeout(
      Promise.resolve().then(() => run(ctx, t)),
      CHECK_TIMEOUT_MS,
      `The checks did not finish in ${CHECK_TIMEOUT_MS / 1000} seconds. Is a query waiting forever, or an await missing?`,
    );
  } catch (err) {
    if (err instanceof Stop) {
      if (err.message) t.fail('Your code finishes in time', err.message);
    } else t.fail('The checks ran', `Something went wrong while checking: ${describe(err)}`);
  }
  if (crashed) t.fail('Nothing crashed in the background', crashed);
  if (!t.results.length) t.fail('Checks ran', 'No check ran.');

  // Clean up: this run's database and connections.
  for (const c of connections) await c.close().catch(() => undefined);
  await db.dropDatabase().catch(() => undefined);
  await client.close().catch(() => undefined);

  if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
  return { checks: t.results, output };
}
