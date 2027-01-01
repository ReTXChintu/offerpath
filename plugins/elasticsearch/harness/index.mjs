// The Elasticsearch plugin's check harness, run by Offerpath's Node helper in
// a child process per check (docs/learn.md, "Node plugins").
//
// There is no Java and no server: the official client talks over HTTP to a
// model of Elasticsearch 9.6 in this process (engine/), empty at the start of
// every run. The model was compared with the real server, request by request
// (deps/reference), and refuses what it doesn't know.
//
// The learner's code is an ES module (main.mjs) that exports functions and
// plain objects; functions get the client as an argument. checks.js:
//
//   export default async function check(ctx, t) {
//     const { search } = await ctx.load(['search']);
//     await ctx.products();                     // the sample shop, in the index "products"
//     const hits = await ctx.call('search runs', () => search(ctx.client, 'mouse'));
//     t.equal(hits.map((h) => h.sku), ['ms-01'], 'Finds the mouse');
//   }
//
// `t`: ok, pass, fail, info, equal, eq, verdict (as in the other plugins).
// `ctx`: code, step, workDir; client (the learner's), admin (the checks' own:
// not noted, never disturbed), wire (wire.mjs: requests, sent, reset, on,
// refuseItems); create(index, body, docs, idField), products(), data; load,
// another, call, attempt, sleep, until, ids(response), logs, show, output.
import { mkdirSync, writeFileSync } from 'node:fs';
import { enableCompileCache, flushCompileCache } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import * as data from './data.mjs';
import { createCluster } from './engine/cluster.mjs';
import { openWire } from './wire.mjs';

const CHECK_TIMEOUT_MS = 15_000;
const CALL_TIMEOUT_MS = 8_000;
/** A real server is slower than the model (deps/reference/against-real.mjs). */
const REAL = 10;
const LEARNER = 'main.mjs';

let Client;
/** The client library, before the run's time limit starts. */
export async function prepare({ root }) {
  if (root) enableCompileCache(join(root, 'runs', 'compile-cache'));
  ({ Client } = await import('@elastic/elasticsearch'));
  flushCompileCache();
}

class Stop extends Error {}

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 5, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 400 ? `${s.slice(0, 397)}...` : s;
};
const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Stop(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

export async function check({ step, code, workDir, reference }) {
  const patience = reference ? REAL : 1;
  const secrets = [];
  /** Takes the run's folder and port out of text we show. */
  const hide = (text) => {
    let s = String(text ?? '');
    for (const [secret, name] of secrets) s = s.split(secret).join(name);
    return s;
  };
  const fwd = workDir.split('\\').join('/');
  for (const p of [`file:///${encodeURI(fwd)}/`, `file:///${fwd}/`, `file://${fwd}/`, `${workDir}\\`, `${fwd}/`, workDir, fwd]) secrets.push([p, '']);

  const lineOf = (err) => {
    const m = /main(?:-\d+)?\.mjs(?:\?v=\d+)?:(\d+)/.exec(String(err?.stack ?? ''));
    return m ? Number(m[1]) : null;
  };
  /** One line for a person. An answer of Elasticsearch is its status, type and reason. */
  const describe = (err) => {
    if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
    const line = lineOf(err);
    const where = line ? ` (your code, line ${line})` : '';
    const body = err.meta?.body;
    if (err.name === 'ResponseError') {
      // The root cause says what is wrong; the outer error often only says where ("[bool] failed to parse field [must]").
      const cause = body?.error?.failed_shards?.[0]?.reason ?? body?.error?.root_cause?.[0] ?? body?.error;
      if (cause?.type === 'not_in_this_lab') return `${cause.reason}${where}`;
      if (cause?.reason) {
        let deepest = body.error;
        while (deepest?.caused_by?.reason && deepest.caused_by.type !== 'named_object_not_found_exception') deepest = deepest.caused_by;
        const more = deepest?.reason && !cause.reason.includes(deepest.reason) && !deepest.reason.includes(cause.reason) && body.error.type === 'x_content_parse_exception' ? ` (${deepest.reason})` : '';
        return `Elasticsearch answered ${err.statusCode} ${cause.type}: ${hide(cause.reason)}${more}${where}`;
      }
      if (body?.found === false) return `Elasticsearch answered 404: there is no document "${body._id}" in ${body._index}. The client turns a 404 into an error${where}`;
      return `Elasticsearch answered ${err.statusCode}${typeof body?.error === 'string' ? `: ${body.error}` : ''}${where}`;
    }
    const generic = err.name === 'Error' || err.message.startsWith(err.name);
    return hide(`${generic ? '' : `${err.name}: `}${err.message.slice(0, 600)}${where}`);
  };

  const logs = [];
  const log = (level, args) => {
    logs.push(hide((level === 'log' || level === 'info' ? '' : `[${level}] `) + args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? describe(a) : show(a))).join(' ')));
    if (logs.length > 300) logs.shift();
  };
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) console[level] = (...args) => log(level, args);

  // ---- the results
  const results = [];
  const add = (r) => {
    results.push({ id: `check-${results.length + 1}`, ...r });
    return r.ok;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(actual, expected)
      ? add({ label, ok: true })
      : add({ label, ok: false, expected: show(expected), got: show(actual), message: hide(failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.`) });
  const t = {
    ok: (cond, label, failMessage) => add(cond ? { label, ok: true } : { label, ok: false, message: hide(failMessage ?? label) }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: hide(message ?? label) }),
    info: (label, info) => add({ label, ok: true, info: hide(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') => add(v?.ok ? { label, ok: true, ...(v.message ? { message: v.message } : {}) } : { label, ok: false, message: hide(v?.message || 'The check failed.') }),
  };
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describe(err)}. Is an await missing?`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed: ${describe(err)}`;
  });

  // ---- files, server, clients
  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, LEARNER), code);
  for (const [name, text] of Object.entries(step.extra ?? {})) {
    if (name.includes('..') || name.startsWith('/') || name.includes(':')) continue;
    mkdirSync(dirname(join(workDir, name)), { recursive: true });
    writeFileSync(join(workDir, name), text);
  }
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');
  const cluster = reference ? null : createCluster();
  const wire = await openWire(reference ?? cluster);
  secrets.push([`127.0.0.1:${wire.port}`, 'elasticsearch:9200']);
  const connect = (options = {}) => new Client({ node: wire.url, requestTimeout: 10_000 * patience, ...options });
  const client = connect();
  const admin = connect({ headers: { 'x-lab': 'checks' } });
  const output = [];
  const done = () => {
    if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
    const sent = wire.requests.slice(-25).map((r) => `${r.method} ${r.path}${Object.keys(r.query).length ? `?${new URLSearchParams(r.query)}` : ''} → ${r.status ?? 'no answer'}${r.response?.hits?.hits ? `, ${r.response.hits.total?.value ?? '?'} found` : ''}`);
    if (sent.length) output.push({ type: 'text', tone: 'info', text: `What your code sent${wire.requests.length > 25 ? ` (the last 25 of ${wire.requests.length})` : ''}:\n${sent.join('\n')}` });
    return { checks: results, output };
  };

  let version = 0;
  const load = async (names = []) => {
    let mod;
    try {
      mod = await import(`${pathToFileURL(join(workDir, LEARNER)).href}?v=${++version}`);
    } catch (err) {
      const missing = err?.code === 'ERR_MODULE_NOT_FOUND' && /Cannot find package '([^']+)'/.exec(err.message)?.[1];
      t.fail(
        'Your code loads',
        missing
          ? `The package "${missing}" is not in this lab. You get the client as an argument.`
          : err?.name === 'SyntaxError'
            ? `Your code has a syntax error${lineOf(err) ? ` on line ${lineOf(err)}` : ''}: ${err.message}`
            : `Your code threw while it loaded: ${describe(err)}`,
      );
      throw new Stop();
    }
    for (const n of names)
      if (mod[n] === undefined) {
        t.fail(`\`${n}\` is exported`, `Keep \`export\` and the name \`${n}\`: the checks use it. Did you rename or delete it?`);
        throw new Stop();
      }
    return mod;
  };
  const ctx = {
    code,
    step,
    workDir,
    client,
    admin,
    wire,
    data,
    logs: () => logs.slice(),
    show,
    describe,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    /** Imports the learner's module; a load error or a missing export is one red line and ends the check. */
    load,
    /** The module again with its own state, as a second server of the same service has it. */
    another: load,
    /** Awaits fn(); on a throw or a hang, one red line with `label`, and the check ends. */
    async call(label, fn, ms = CALL_TIMEOUT_MS) {
      try {
        return await withTimeout(Promise.resolve().then(fn), ms * patience, `It did not finish in ${ms / 1000} seconds. Is there a loop that never ends, or something that never comes?`);
      } catch (err) {
        t.fail(label, err instanceof Stop ? err.message : `It threw: ${describe(err)}`);
        throw new Stop();
      }
    },
    /** `{ value }` or `{ error, message }`, without ending the check. */
    async attempt(fn, ms = CALL_TIMEOUT_MS) {
      try {
        return { value: await withTimeout(Promise.resolve().then(fn), ms * patience, 'It did not finish in time.') };
      } catch (error) {
        return { error, message: error instanceof Stop ? error.message : describe(error) };
      }
    },
    async until(fn, ms = 3000) {
      const end = Date.now() + ms;
      for (;;) {
        const value = await fn();
        if (value) return value;
        if (Date.now() > end) return null;
        await new Promise((r) => setTimeout(r, 20));
      }
    },
    /**
     * A new index with documents in it, made by the checks. `body` can be the
     * learner's: an error of Elasticsearch is then one red line with `label`.
     */
    async create(index, body = {}, docs = [], idField = 'id', label = `The index "${index}" can be created`) {
      await ctx.call(label, async () => {
        await admin.indices.create({ index, ...body, settings: { number_of_replicas: 0, ...body.settings } });
        await ctx.fill(index, docs, idField);
      });
    },
    /** Adds documents and makes them searchable. A refused one is an error that says why. */
    async fill(index, docs, idField = 'id') {
      for (let i = 0; i < docs.length; i += 1000) {
        const r = await admin.bulk({ refresh: true, operations: docs.slice(i, i + 1000).flatMap((d) => [{ index: { _index: index, _id: d[idField] } }, d]) });
        const bad = r.items.map((x) => x.index).find((x) => x.error);
        if (bad) throw new Error(`The document "${bad._id}" was refused: ${bad.error.type}: ${bad.error.reason}`);
      }
    },
    /** The sample shop in the index "products". */
    products: (body = { mappings: data.productMappings }, docs = data.products) => ctx.create('products', body, docs, 'sku'),
    ids: (r) => (r?.hits?.hits ?? []).map((h) => h._id),
    output(title, value) {
      output.push({ type: 'json', title, value });
    },
  };

  try {
    const { default: run } = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
    await withTimeout(
      Promise.resolve().then(() => run(ctx, t)),
      CHECK_TIMEOUT_MS * patience,
      `The checks did not finish in ${CHECK_TIMEOUT_MS / 1000} seconds. Is something waiting forever?`,
    );
  } catch (err) {
    if (!(err instanceof Stop)) t.fail('The checks run', `Something went wrong while checking: ${describe(err)}`);
    else if (err.message) t.fail('It finishes in time', err.message);
  }
  if (crashed) t.fail('Nothing crashed in the background', crashed);
  if (!results.length) t.fail('Checks ran', 'No check ran.');
  await Promise.allSettled([client.close(), admin.close()]);
  wire.close();
  cluster?.close();
  return done();
}
