// The Azure plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins"). No request ever leaves
// this computer: storage is Azurite (services.mjs), the rest are the models here.
//
// Same contract as plugins/node: the learner's code is an ES module, main.mjs,
// that imports the real `@azure/…` packages of the pack; the step's checks.js
// is a real ES module:
//
//   export const virtualTime = true;             // optional: the clock below, for steps that wait
//   export default async function check(ctx, t) {
//     const mod = await ctx.load(['save']);
//     if (!mod) return;
//     const s = await ctx.storage();              // an empty storage account of this check's own
//     const seen = await ctx.watch(() => mod.save(s.blobs, 'a.txt'));
//     if (!ctx.finished(t, seen, 'save() works')) return;
//     t.equal(seen.requests.length, 1, 'One request');
//   }
//
// `t` has ok, pass, fail, info, equal, eq and verdict. `ctx` has code, step,
// workDir, load(names), logs(), describe, show, attempt(fn), finished(t, result,
// label), sleep, watch(fn), and one function per service: storage(), cloud(),
// functions(storage), bus(), cosmos(), bicep(params), kql(tables, now); with
// virtualTime also clock, until(promise) and run(limits).
// In a Bicep or KQL step the editor's text is not JavaScript: nothing is loaded.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import diagnostics from 'node:diagnostics_channel';
import { mkdirSync, writeFileSync } from 'node:fs';
import { enableCompileCache, flushCompileCache } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { compileBicep, secretsIn } from './bicep.mjs';
import { createClock, real } from './clock.mjs';
import { createCosmos } from './cosmos.mjs';
import { createFunctionsHost } from './functions-host.mjs';
import { KqlError, runKql } from './kql.mjs';
import { createServiceBus } from './servicebus.mjs';
import { stayHome } from './stay-home.mjs';

const CHECK_TIMEOUT_MS = 20_000;
const LEARNER = 'main.mjs';
/** Azurite's development key, the same for everybody and printed in Microsoft's docs. */
const DEV_KEY = 'Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==';

stayHome();

/** Loads the SDK packages this step names before the run's time limit starts. */
export async function prepare(job) {
  if (job?.root) enableCompileCache(join(job.root, 'runs', 'compile-cache'));
  const text = `${job?.code}${job?.step?.checks}`;
  const wanted = new Set([...text.matchAll(/@azure\/(storage-blob|storage-queue|data-tables|identity|keyvault-secrets)/g)].map((m) => m[0]));
  if (/ctx\.(storage|cloud)\(/.test(text)) for (const p of ['storage-blob', 'storage-queue', 'data-tables']) wanted.add(`@azure/${p}`);
  await Promise.all([...wanted].map((p) => import(p)));
  flushCompileCache();
}

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 300 ? s.slice(0, 297) + '...' : s;
};

/** Absolute paths and file URLs out of a message: "main.mjs", not C:\Users\…\main.mjs. */
function hidePaths(text, workDir) {
  const fwd = workDir.split('\\').join('/');
  let s = String(text ?? '');
  for (const p of [`file:///${encodeURI(fwd)}/`, `file:///${fwd}/`, `file://${fwd}/`, `${workDir}\\`, `${workDir}/`, `${fwd}/`]) s = s.split(p).join('');
  return s;
}

function lineOf(err) {
  const m = /main\.mjs(?:\?v=\d+)?:(\d+)/.exec(`${err?.stack ?? ''}`);
  return m ? Number(m[1]) : null;
}

/** One line for a person. An Azure error is its status, its code and its first sentence. */
function describe(err, workDir) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const line = lineOf(err);
  const where = line ? ` (your code, line ${line})` : '';
  if (err.statusCode && (err.details || err.request || err.name === 'RestError')) {
    const code = err.code ?? err.details?.errorCode ?? err.details?.odataError?.code;
    let said = String(err.message).split('\n')[0];
    try {
      said = JSON.parse(err.message)['odata.error'].message.value.split('\n')[0];
    } catch {
      /* not a table's JSON */
    }
    if (code === 'PopReceiptMismatch') said = 'The pop receipt is not the latest one of this message.';
    if (!said.trim() || said === code || /^Unexpected status code/.test(said)) said = { 401: 'You are not signed in: no token, key or signature came with the request.', 403: 'No role assignment or signature allows this.', 404: 'It does not exist.' }[err.statusCode] ?? 'No more details.';
    return `Azure answered ${err.statusCode}${code ? ` ${code}` : ''}: ${said.slice(0, 300)}${where}`;
  }
  const name = err.name && err.name !== 'Error' && !err.message.startsWith(err.name) ? `${err.name}: ` : '';
  return hidePaths(`${name}${err.message.slice(0, 600)}${where}`, workDir);
}

function makeTester() {
  const results = [];
  const add = (r) => {
    results.push({ id: `check-${results.length + 1}`, ...r });
    return r.ok;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(actual, expected)
      ? add({ label, ok: true })
      : add({ label, ok: false, expected: show(expected), got: show(actual), message: failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.` });
  return {
    results,
    ok: (cond, label, failMessage) => add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(v?.ok ? { label, ok: true, ...(v.message ? { message: v.message } : {}) } : { label, ok: false, message: v?.message || 'The check failed.' }),
  };
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = real.setTimeout(() => reject(Object.assign(new Error(message), { timeout: true })), ms);
    }),
  ]).finally(() => real.clearTimeout(timer));
};

/** Every HTTP request this process sends, as the SDK really sent it. */
function recordRequests() {
  const all = [];
  const entries = new WeakMap();
  diagnostics.subscribe('http.client.request.start', ({ request }) => {
    if (request.getHeader('x-lab-onward')) return;
    const url = new URL(request.path, `${request.protocol}//${request.host}`);
    const entry = { method: request.method, path: decodeURIComponent(url.pathname), query: Object.fromEntries(url.searchParams), headers: { ...request.getHeaders() }, status: null };
    entries.set(request, entry);
    all.push(entry);
  });
  diagnostics.subscribe('http.client.response.finish', ({ request, response }) => {
    const entry = entries.get(request);
    if (entry) entry.status = response.statusCode;
  });
  return all;
}

/** A storage account of this check's own in Azurite, with clients for it. */
async function createStorage(azurite) {
  const [{ BlobServiceClient, StorageSharedKeyCredential, generateAccountSASQueryParameters, AccountSASPermissions, AccountSASResourceTypes, AccountSASServices }, { QueueServiceClient }, { TableClient, TableServiceClient }] =
    await Promise.all([import('@azure/storage-blob'), import('@azure/storage-queue'), import('@azure/data-tables')]);
  const account = `lab${randomBytes(6).toString('hex')}`;
  const url = Object.fromEntries(['blob', 'queue', 'table'].map((s) => [s, `${azurite[s]}/${account}`]));
  const connectionString = `DefaultEndpointsProtocol=http;AccountName=${account};AccountKey=${DEV_KEY};BlobEndpoint=${url.blob};QueueEndpoint=${url.queue};TableEndpoint=${url.table};`;
  const blobs = BlobServiceClient.fromConnectionString(connectionString);
  const queues = QueueServiceClient.fromConnectionString(connectionString);
  const tableService = TableServiceClient.fromConnectionString(connectionString, { allowInsecureConnection: true });
  const text = async (container, name) => {
    try {
      return (await blobs.getContainerClient(container).getBlobClient(name).downloadToBuffer()).toString('utf8');
    } catch {
      return undefined;
    }
  };
  return {
    account,
    url,
    endpoints: azurite,
    connectionString,
    blobs,
    queues,
    table: (name) => TableClient.fromConnectionString(connectionString, name, { allowInsecureConnection: true }),
    sas: () =>
      generateAccountSASQueryParameters(
        { expiresOn: new Date(real.Date.now() + 3_600_000), permissions: AccountSASPermissions.parse('rwdlacupfti'), resourceTypes: AccountSASResourceTypes.parse('sco').toString(), services: AccountSASServices.parse('btq').toString() },
        new StorageSharedKeyCredential(account, DEV_KEY),
      ).toString(),
    // ---- What setups and checks need all the time.
    async container(name) {
      const c = blobs.getContainerClient(name);
      await c.createIfNotExists();
      return c;
    },
    async queue(name) {
      const q = queues.getQueueClient(name);
      await q.createIfNotExists();
      return q;
    },
    /** A message as a queue trigger expects it: JSON in Base64. */
    send: (queue, value) => queues.getQueueClient(queue).sendMessage(Buffer.from(JSON.stringify(value)).toString('base64')),
    async newTable(name) {
      const table = TableClient.fromConnectionString(connectionString, name, { allowInsecureConnection: true });
      await table.createTable();
      return table;
    },
    async put(container, name, body, options) {
      const data = Buffer.from(body);
      const c = blobs.getContainerClient(container);
      await c.createIfNotExists();
      return c.getBlockBlobClient(name).upload(data, data.length, options);
    },
    text,
    json: async (container, name) => {
      const s = await text(container, name);
      try {
        return JSON.parse(s);
      } catch {
        return undefined;
      }
    },
    async names(container) {
      const out = [];
      try {
        for await (const b of blobs.getContainerClient(container).listBlobsFlat()) out.push(b.name);
      } catch {
        return undefined;
      }
      return out;
    },
    /** How many messages a queue holds, also the ones that are hidden; undefined without the queue. */
    async count(queue) {
      try {
        return (await queues.getQueueClient(queue).getProperties()).approximateMessagesCount;
      } catch {
        return undefined;
      }
    },
    async rows(name) {
      const out = [];
      try {
        for await (const e of TableClient.fromConnectionString(connectionString, name, { allowInsecureConnection: true }).listEntities()) out.push(e);
      } catch {
        return undefined;
      }
      return out;
    },
    /** Azurite keeps everything in memory: leave nothing behind. */
    async clear() {
      const quiet = (p) => p.catch(() => {});
      for await (const c of blobs.listContainers()) await quiet(blobs.deleteContainer(c.name));
      for await (const q of queues.listQueues()) await quiet(queues.deleteQueue(q.name));
      for await (const x of tableService.listTables()) await quiet(tableService.deleteTable(x.name));
    },
  };
}

export async function check({ step, code, workDir, services }) {
  const logs = [];
  const fmt = (args) => args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? describe(a, workDir) : show(a))).join(' ');
  const log = (line) => {
    logs.push(hidePaths(line, workDir));
    if (logs.length > 500) logs.shift();
  };
  for (const level of ['log', 'info', 'warn', 'error', 'debug'])
    // eslint-disable-next-line no-console -- the learner's console output is captured for the output panel
    console[level] = (...args) => log((level === 'log' || level === 'info' ? '' : `[${level}] `) + fmt(args));
  const t = makeTester();
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describe(err, workDir)}`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed: ${describe(err, workDir)}`;
  });

  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, LEARNER), code);
  for (const [name, text] of Object.entries(step.extra ?? {})) {
    if (name.includes('..') || name.startsWith('/') || name.includes(':')) continue;
    mkdirSync(dirname(join(workDir, name)), { recursive: true });
    writeFileSync(join(workDir, name), text);
  }
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');
  const output = [];
  const done = () => {
    if (logs.length) output.unshift({ type: 'logs', lines: logs.slice(-200) });
    return { checks: t.results, output };
  };

  let spec;
  try {
    spec = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
  } catch (err) {
    t.fail('The step’s checks load', String(err?.message ?? err));
    return done();
  }

  const requests = recordRequests();
  const accounts = [];
  const clouds = [];
  let version = 0;
  let loadFailed = false;
  const ctx = {
    code,
    step,
    workDir,
    logs: () => logs.slice(),
    log,
    describe: (err) => describe(err, workDir),
    show,
    sleep: (ms) => new Promise((r) => real.setTimeout(r, ms)),
    /** `{ value }` or `{ error }`. */
    async attempt(fn) {
      try {
        return { value: await fn() };
      } catch (error) {
        return { error };
      }
    },
    /** Like attempt, with the HTTP requests sent meanwhile: `{ value | error, requests: [{ method, path, query, headers, status }] }`. */
    async watch(fn) {
      const from = requests.length;
      const r = await ctx.attempt(fn);
      return { ...r, requests: requests.slice(from) };
    },
    /** Bytes of request bodies sent so far. */
    sentBytes: () => requests.reduce((n, r) => n + Number(r.headers['content-length'] ?? 0), 0),
    /** Writes JSON to a blob before it returns: "somebody else" inside a callback that can't wait. */
    syncPut(url, storage, value) {
      const put = 'fetch(process.argv[1], { method: "PUT", body: process.argv[2], headers: { "x-ms-blob-type": "BlockBlob" } }).then((r) => process.exit(r.ok ? 0 : 1))';
      execFileSync(process.execPath, ['-e', put, `${url.split('?')[0]}?${storage.sas()}`, JSON.stringify(value)], { windowsHide: true, timeout: 8000 });
    },
    /** One red line when a call threw or never settled; true when it resolved. */
    finished(t, r, label) {
      if (r.stuck) return t.fail(label, 'It never finished: something is still waiting after an hour of virtual time (a promise that never settles, or a retry that never stops).');
      if (r.error !== undefined) return t.fail(label, `It rejected: ${describe(r.error, workDir)}`);
      return true;
    },
    async storage() {
      const s = await createStorage(services.azurite);
      accounts.push(s);
      return s;
    },
    /** Entra ID, managed identity, RBAC and Key Vault in front of a storage account (cloud.mjs). */
    async cloud(storage) {
      const s = storage ?? (await ctx.storage());
      const { createCloud } = await import('./cloud.mjs');
      const cloud = await createCloud({ account: s.account, endpoints: s.endpoints, delegationSeed: services.azurite.delegationSeed, sas: s.sas() });
      clouds.push(cloud);
      return Object.assign(cloud, { storage: s });
    },
    /** The Functions host: make it before `load`, so the learner's functions can register. */
    functions: (storage) => createFunctionsHost({ storage, log }),
    bus: () => createServiceBus(ctx.clock),
    cosmos: () => createCosmos(ctx.clock ? { now: ctx.clock.now, sleep: ctx.clock.sleep } : {}),
    /** The editor's Bicep file worked out, or null after one red line. */
    bicep(params, { quiet = false, group } = {}) {
      const d = compileBicep(code, { params, group });
      if (d.ok) {
        if (!quiet && !output.length)
          output.push({ type: 'text', tone: 'info', text: `This file asks Azure for:\n${d.resources.filter((r) => r.condition && !r.existing).map((r) => `- ${r.type}  ${r.fullName}`).join('\n') || '- nothing'}` });
        return d;
      }
      if (!loadFailed) {
        loadFailed = true;
        const [e] = d.errors;
        t.fail('The Bicep file compiles', `${e.message}${e.line ? ` (line ${e.line})` : ''}`);
      }
      return null;
    },
    secretsIn,
    /** For Bicep steps: what a role id in a role assignment lets an identity do. */
    async roleAllows(roleId, what) {
      const { DATA_ACTIONS, roleAllows } = await import('./cloud.mjs');
      return roleAllows(roleId, DATA_ACTIONS[what]);
    },
    /** The editor's KQL run on tables: its rows, or null after one red line. */
    kql(tables, now) {
      try {
        const rows = runKql(code, tables, { now });
        if (!output.length) output.push({ type: 'json', title: `${rows.length} row${rows.length === 1 ? '' : 's'}`, value: rows.slice(0, 20) });
        return rows;
      } catch (e) {
        if (!loadFailed) {
          loadFailed = true;
          t.fail('The query runs', e instanceof KqlError ? `${e.message}${e.line ? ` (line ${e.line})` : ''}` : `The lab could not run this query: ${e.message}`);
        }
        return null;
      }
    },
    /** Another query on the same tables, for comparing. */
    runKql: (query, tables, now) => runKql(query, tables, { now }),
    /** Imports the learner's module fresh. Null (after one red line) when it does not load. */
    async load(names = []) {
      version += 1;
      let mod;
      try {
        mod = await import(`${pathToFileURL(join(workDir, LEARNER)).href}?v=${version}`);
      } catch (err) {
        if (!loadFailed) {
          loadFailed = true;
          const missing = err?.code === 'ERR_MODULE_NOT_FOUND' && /Cannot find package '([^']+)'/.exec(err.message)?.[1];
          t.fail(
            'Your code loads',
            missing
              ? `The package "${missing}" is not in this lab. The task says which ones you need.`
              : err?.name === 'SyntaxError'
                ? `Your code has a syntax error${lineOf(err) ? ` on line ${lineOf(err)}` : ''}: ${hidePaths(err.message, workDir)}`
                : `Your code threw while it loaded: ${describe(err, workDir)}`,
          );
        }
        return null;
      }
      for (const n of names) {
        if (mod[n] === undefined) {
          if (!loadFailed) {
            loadFailed = true;
            t.fail(`\`${n}\` is exported`, `Keep \`export\` on \`${n}\`: the checks import it by that name. Did you rename or delete it?`);
          }
          return null;
        }
      }
      return mod;
    },
  };
  if (spec.virtualTime) {
    const clock = createClock();
    clock.install();
    Object.assign(ctx, { clock, until: clock.until, run: clock.run });
  }

  try {
    await withTimeout(
      Promise.resolve().then(() => spec.default(ctx, t)),
      CHECK_TIMEOUT_MS,
      `Stopped after ${CHECK_TIMEOUT_MS / 1000} seconds. Is there a loop that never ends, or something that is awaited and never comes?`,
    );
  } catch (err) {
    t.fail(err?.timeout ? 'It finishes in time' : 'The checks run', err?.timeout ? err.message : `Something threw: ${describe(err, workDir)}`);
  }
  if (crashed) t.fail('Nothing crashed in the background', crashed);
  await withTimeout(Promise.all([...clouds.map((c) => c.close()), ...accounts.map((a) => a.clear())]), 3000, '').catch(() => {});
  return done();
}
