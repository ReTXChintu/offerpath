// The AWS plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins"). The learner's code and the
// checks talk to an AWS emulator (moto), never to real AWS.
//
// Where the emulator is: the plugin's `endpoint` setting, which the desktop
// keeps in `<plugin root>/settings.json` (`{ "endpoint": "http://…:4566" }`);
// without it, the default in plugin.json. When it can't be reached, the run is
// one red line that says how to fix it.
//
// Each run: the lesson's resources are deleted first (every resource whose
// name starts with `op-<lesson id>-`; nothing else is touched), the step's
// `setup(ctx)` builds its starting resources, then the checks run.
//
// The learner's code is an ES module, main.mjs, that imports ready clients from
// './aws.mjs' (s3, sqs, ddb, doc, sns, iam, sts, secrets, ssm, cw, logs, and
// `config` for their own clients) and commands from the real SDK packages.
// The step's checks.js is a real ES module:
//
//   export async function setup(ctx) { await ctx.createQueue('op-sqs-jobs'); }
//   export default async function check(ctx, t) {
//     const mod = await ctx.load(['main']);
//     if (!mod) return;
//     const r = await ctx.call('main() runs', () => mod.main());
//     if (!r.ok) return;
//     t.equal(r.value, 3, 'main() returns 3');
//   }
//
// `t` is the shared tester (ok, pass, fail, info, equal, eq, verdict). `ctx` has
// code, step, workDir, prefix, endpoint, region, account, aws (the checks' own
// clients), load(names), call(label, fn), invoke(handler, events) (Lambda
// steps), logs(), calls() (the SDK commands the learner's clients sent),
// used(command), fetches(), show, sdk (the SDK modules) and the helpers in aws.mjs
// (queueUrl, peek, bodies, head, objectText, describeTable, items, allows, …).
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { ACCOUNT, REGION, clientConfig, createClients, makeHelpers, resetPrefix, sdk } from './aws.mjs';

const CHECK_TIMEOUT_MS = 35_000;
const LEARNER = 'main.mjs';
export const FALLBACK_ENDPOINT = 'http://100.64.0.12:4566';
export const DOCKER_COMMAND = 'docker run --rm -p 4566:5000 --name moto motoserver/moto:latest';

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const validUrl = (v) => typeof v === 'string' && /^https?:\/\/[^\s/]+/i.test(v.trim());

/**
 * The emulator's address: `endpoint` in `<root>/settings.json`, else the
 * manifest's default (`<content>/plugin.json`), else the office server.
 * A trailing slash is dropped.
 */
export function resolveEndpoint(root, content = root) {
  const saved = root && existsSync(join(root, 'settings.json')) ? readJson(join(root, 'settings.json')) : null;
  const manifest = content ? readJson(join(content, 'plugin.json')) : null;
  const fallback = manifest?.settings?.find((s) => s.key === 'endpoint')?.default;
  const pick = [saved?.endpoint, fallback, FALLBACK_ENDPOINT].find(validUrl);
  return pick.trim().replace(/\/+$/, '');
}

export function unreachableMessage(endpoint) {
  return `Can't reach the AWS emulator at ${endpoint}. Is Tailscale connected? Or start a local one with Docker: ${DOCKER_COMMAND} and choose "Local Docker" in the plugin's settings.`;
}

/** True when any HTTP answer comes back from the endpoint within the time. */
export async function reachable(endpoint, timeoutMs = 4000) {
  try {
    await fetch(endpoint, { signal: AbortSignal.timeout(timeoutMs) });
    return true;
  } catch {
    return false;
  }
}

export function isNetworkError(err) {
  const text = [err?.name, err?.code, err?.message, err?.cause?.code, err?.cause?.message]
    .filter(Boolean)
    .join(' ');
  return /ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|fetch failed|socket hang up|ECONNRESET/i.test(
    text,
  );
}

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 300 ? s.slice(0, 297) + '...' : s;
};

function hidePaths(text, workDir) {
  const fwd = workDir.split('\\').join('/');
  let s = String(text ?? '');
  for (const p of [`file:///${fwd}/`, `file://${fwd}/`, `${workDir}\\`, `${workDir}/`, `${fwd}/`])
    s = s.split(p).join('');
  return s;
}

function lineOf(err) {
  const m = /main\.mjs(?:\?v=\d+)?:(\d+)/.exec(`${err?.stack ?? ''}`);
  return m ? Number(m[1]) : null;
}

function makeDescribe(workDir, endpoint) {
  return (err) => {
    if (isNetworkError(err)) return unreachableMessage(endpoint);
    if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
    const line = lineOf(err);
    const name =
      err.name && err.name !== 'Error' && !String(err.message).startsWith(err.name) ? `${err.name}: ` : '';
    const status = err.$metadata?.httpStatusCode ? ` (HTTP ${err.$metadata.httpStatusCode})` : '';
    return hidePaths(`${name}${err.message}${status}${line ? ` (your code, line ${line})` : ''}`, workDir);
  };
}

export function makeTester() {
  const results = [];
  const add = (r) => {
    results.push({ id: `check-${results.length + 1}`, ...r });
    return r.ok;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(actual, expected)
      ? add({ label, ok: true })
      : add({
          label,
          ok: false,
          expected: show(expected),
          got: show(actual),
          message: failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.`,
        });
  return {
    results,
    ok: (cond, label, failMessage) =>
      add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(
        v?.ok
          ? { label, ok: true, ...(v.message ? { message: v.message } : {}) }
          : { label, ok: false, message: v?.message || 'The check failed.' },
      ),
  };
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(message), { timeout: true })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** The module the learner imports as './aws.mjs': the clients made below. */
const AWS_MODULE = `// Clients for the AWS emulator (made by Offerpath's checks).
// In real code you would write: const s3 = new S3Client({}); and the SDK would
// take the region and the role's temporary keys from the environment.
const a = globalThis.__offerpathAws;
export const { s3, sqs, ddb, doc, sns, iam, sts, secrets, ssm, cw, logs, config, region, account } = a;
`;

export async function check({ step, code, workDir, root, content }) {
  const endpoint = resolveEndpoint(root, content);
  const describe = makeDescribe(workDir, endpoint);
  const t = makeTester();
  const output = () => (logs.length ? [{ type: 'logs', lines: logs.slice(-200) }] : []);
  const logs = [];

  if (!(await reachable(endpoint))) {
    t.fail('The AWS emulator answers', unreachableMessage(endpoint));
    return { checks: t.results, output: [] };
  }

  // A safety net: a client the learner makes with `new S3Client({})` also
  // goes to the emulator, with fake keys (the helper's environment has none).
  Object.assign(process.env, {
    AWS_ENDPOINT_URL: endpoint,
    AWS_REGION: REGION,
    AWS_DEFAULT_REGION: REGION,
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: 'test',
    AWS_EC2_METADATA_DISABLED: 'true',
  });

  const fmt = (args) => args.map((a) => (typeof a === 'string' ? a : show(a))).join(' ');
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    // eslint-disable-next-line no-console -- the learner's console output is captured for the output panel
    console[level] = (...args) => {
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + hidePaths(fmt(args), workDir));
      if (logs.length > 500) logs.shift();
    };
  }
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describe(err)}`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed: ${describe(err)}`;
  });

  // The learner's fetch calls (a browser upload with a pre-signed URL).
  const fetches = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    fetches.push({
      method: String(init?.method ?? input?.method ?? 'GET').toUpperCase(),
      url: String(input?.url ?? input),
    });
    return realFetch(input, init);
  };

  const record = [];
  const learner = createClients(endpoint, record);
  globalThis.__offerpathAws = { ...learner, config: clientConfig(endpoint), region: REGION, account: ACCOUNT };
  const aws = createClients(endpoint);
  const helpers = makeHelpers(aws);
  const lessonId = String(step.key ?? 'lesson/step').split('/')[0];
  const prefix = `op-${lessonId}-`;

  writeFileSync(join(workDir, LEARNER), code);
  writeFileSync(join(workDir, 'aws.mjs'), AWS_MODULE);
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');

  let version = 0;
  let loadFailed = false;
  const ctx = {
    code,
    step,
    workDir,
    prefix,
    endpoint,
    region: REGION,
    account: ACCOUNT,
    aws,
    sdk,
    show,
    describe,
    ...helpers,
    logs: () => logs.slice(),
    /** The SDK commands the learner's clients sent: `{ service, command, input }`. */
    calls: () => record.slice(),
    /** How many times the learner's clients sent `command` (e.g. 'QueryCommand'). */
    used: (command) => record.filter((r) => r.command === command).length,
    /** The learner's fetch calls: `{ method, url }`. */
    fetches: () => fetches.slice(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    safe: async (fn) => {
      try {
        return await fn();
      } catch {
        return undefined;
      }
    },
    /** Imports the learner's module fresh. Null (after one red line) when it does not load. */
    async load(names = []) {
      version += 1;
      let mod;
      try {
        mod = await import(`${pathToFileURL(join(workDir, LEARNER)).href}?v=${version}`);
      } catch (err) {
        if (!loadFailed) {
          loadFailed = true;
          t.fail(
            'Your code loads',
            err?.name === 'SyntaxError'
              ? `Your code has a syntax error${lineOf(err) ? ` on line ${lineOf(err)}` : ''}: ${err.message}`
              : `Your code threw while it loaded: ${describe(err)}`,
          );
        }
        return null;
      }
      for (const n of names) {
        if (typeof mod[n] !== 'function') {
          if (!loadFailed) {
            loadFailed = true;
            t.fail(
              `\`${n}\` is exported`,
              `Keep \`export\` on the function \`${n}\`: the checks call it by that name. Did you rename or delete it?`,
            );
          }
          return null;
        }
      }
      return mod;
    },
    /** Runs `fn`; `{ ok: true, value }`, or `{ ok: false, error }` after a red line `label`. */
    async call(label, fn) {
      try {
        return { ok: true, value: await fn() };
      } catch (error) {
        t.fail(label, `It threw: ${describe(error)}`);
        return { ok: false, error };
      }
    },
    /**
     * Calls a Lambda handler with each `{ name, event }` like the Lambda
     * runtime would (a copy of the event and a context object):
     * `[{ name, result, error }]` (error is a readable message).
     */
    async invoke(handler, events) {
      const out = [];
      for (const ev of events) {
        const context = {
          awsRequestId: randomUUID(),
          functionName: `${prefix}fn`,
          memoryLimitInMB: '256',
          getRemainingTimeInMillis: () => 3000,
        };
        try {
          out.push({ name: ev.name, result: await handler(structuredClone(ev.event), context) });
        } catch (err) {
          out.push({ name: ev.name, error: describe(err) });
        }
      }
      return out;
    },
  };

  let spec;
  try {
    spec = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
  } catch (err) {
    return {
      checks: [{ id: 'checks', label: 'The step’s checks load', ok: false, message: String(err?.message ?? err) }],
      output: [],
    };
  }

  try {
    await withTimeout(
      (async () => {
        await resetPrefix(aws, prefix);
        if (spec.setup) await spec.setup(ctx);
      })(),
      20_000,
      'Getting the lesson’s AWS resources ready took more than 20 seconds. Is the emulator slow or busy? Try again.',
    );
  } catch (err) {
    t.fail(
      'The lesson’s AWS resources are ready',
      isNetworkError(err) ? unreachableMessage(endpoint) : `${err?.message ?? err}`,
    );
    return { checks: t.results, output: output() };
  }
  record.length = 0;
  fetches.length = 0;

  try {
    await withTimeout(
      Promise.resolve().then(() => spec.default(ctx, t)),
      CHECK_TIMEOUT_MS,
      `Stopped after ${CHECK_TIMEOUT_MS / 1000} seconds. Is there an endless loop, a missing await, or a long poll? (Keep WaitTimeSeconds at 1 or 2 here.)`,
    );
  } catch (err) {
    t.fail(
      err?.timeout ? 'It finishes in time' : 'The checks run',
      err?.timeout ? err.message : `Your code threw: ${describe(err)}`,
    );
  }
  if (crashed) t.fail('Nothing crashed in the background', crashed);
  return { checks: t.results, output: output() };
}
