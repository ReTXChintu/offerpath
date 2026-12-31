// The Authentication plugin's check harness, run by Offerpath's Node helper in
// a child process per check (docs/learn.md, "Node plugins").
//
// Same contract as plugins/node: the learner's code is an ES module, written
// as main.mjs in the run's work folder, and the step's checks.js is a real ES
// module:
//
//   export default async function check(ctx, t) {
//     const mod = await ctx.load(['createApp']);
//     if (!mod) return;
//     const { http } = await ctx.serve(mod.createApp({ users }));
//     t.status(await http.get('/me'), 401, 'No session: 401');
//   }
//
// `ctx`: code, step, workDir, load(names), logs(), describe(err), show(value),
// attempt(fn) → { value } or { error };
//   serve(app)        an Express app on a free port of 127.0.0.1 with supertest;
//   clock             Date stands still; clock.advance(ms) moves it (clock.mjs);
//   browser()         a model of a browser's cookie and CORS rules (browser.mjs);
//   provider(options) a small OpenID Connect provider (provider.mjs);
//   key(kid), unsigned(claims)  throwaway signing keys and forged tokens;
//   page(html, { csp })         a parsed page and the scripts that would run (page.mjs);
//   collection(docs)            a model of a MongoDB collection (stores.mjs);
//   refreshStore()              the table of refresh tokens (stores.mjs);
//   sqlite(sql)                 a real in-memory SQLite database.
// `t`: ok, pass, fail, info, equal, eq, verdict, status(res, code, label, why).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { enableCompileCache, flushCompileCache } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { createClock } from './clock.mjs';

const CHECK_TIMEOUT_MS = 15_000;
const REQUEST_TIMEOUT_MS = 4_000;
const MAX_SHOWN = 8;
const LEARNER = 'main.mjs';

let supertest;
let tools;

/** Loads Express, jose and supertest before the run's time limit starts. */
export async function prepare(job) {
  if (job?.root) enableCompileCache(join(job.root, 'runs', 'compile-cache'));
  // node:sqlite still announces itself as experimental; the learner's output is not the place.
  process.removeAllListeners('warning');
  const [st, browser, http, page, provider, stores] = await Promise.all([
    import('supertest'),
    import('./browser.mjs'),
    import('./http.mjs'),
    import('./page.mjs'),
    import('./provider.mjs'),
    import('./stores.mjs'),
    import('express'),
    import('cookie-parser'),
  ]);
  supertest = st.default;
  tools = { ...browser, ...http, ...page, ...provider, ...stores };
  flushCompileCache();
}

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v.length > 220 ? `${v.slice(0, 217)}...` : v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 300 ? `${s.slice(0, 297)}...` : s;
};

/** Absolute paths and file URLs out of a message: "main.mjs", not C:\Users\…\main.mjs. */
function hidePaths(text, workDir) {
  const fwd = workDir.split('\\').join('/');
  let s = String(text ?? '');
  for (const p of [`file:///${fwd}/`, `file://${fwd}/`, `${workDir}\\`, `${workDir}/`, `${fwd}/`]) s = s.split(p).join('');
  return s;
}

/** The line of a stack or a syntax error that points into main.mjs. */
function lineOf(err) {
  const m = /main\.mjs(?:\?v=\d+)?:(\d+)/.exec(`${err?.stack ?? ''}`);
  return m ? Number(m[1]) : null;
}

/** Node keeps the line of a module's syntax error to itself on import; `node --check` prints it. */
function lineOfSyntaxError(file) {
  const said = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', timeout: 5000, windowsHide: true });
  const m = /main\.mjs:(\d+)/.exec(said.stderr ?? '');
  return m ? Number(m[1]) : null;
}

function describe(err, workDir) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const line = lineOf(err);
  const name = err.name && err.name !== 'Error' && !err.message.startsWith(err.name) ? `${err.name}: ` : '';
  const cause = err.cause instanceof Error && err.message === 'fetch failed' ? ` (${err.cause.message})` : '';
  return hidePaths(`${name}${err.message}${cause}${line ? ` (your code, line ${line})` : ''}`, workDir);
}

/** Something the learner should read as it is, with its own check label. */
class LabError extends Error {
  constructor(label, message) {
    super(message);
    this.label = label;
  }
}

/** Express's own error page (a whole HTML page with a stack) as the line that matters. */
function errorPage(text) {
  const pre = /<title>Error<\/title>[\s\S]*<pre>([\s\S]*?)<\/pre>/.exec(text ?? '')?.[1];
  if (!pre) return null;
  const said = pre
    .split('<br>')[0]
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  const line = /main\.mjs(?:\?v=\d+)?:(\d+)/.exec(pre)?.[1];
  return `${said}${line ? ` (your code, line ${line})` : ''}`;
}

const valueOf = (res) => (/json/.test(res.headers?.['content-type'] ?? '') ? res.body : (errorPage(res.text) ?? res.text));

function makeTester() {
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
    ok: (cond, label, failMessage) => add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(v?.ok ? { label, ok: true, ...(v.message ? { message: v.message } : {}) } : { label, ok: false, message: v?.message || 'The check failed.' }),
    /** The status of a supertest or browser answer, with its body when it is another one. */
    status: (res, code, label, why) =>
      res.status === code
        ? add({ label, ok: true })
        : add({
            label,
            ok: false,
            expected: `status ${code}`,
            got: `status ${res.status} ${show(valueOf(res) ?? '')}`,
            message: `Expected status ${code}, got ${res.status}.${why ? ` ${why}` : ''}`,
          }),
  };
}

export async function check({ step, code, workDir }) {
  const logs = [];
  const shown = [];
  const open = [];
  const fmt = (args) => args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? describe(a, workDir) : show(a))).join(' ');
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) => {
      // Express prints an unhandled error with its whole stack: the first line says enough.
      const line = hidePaths(fmt(args), workDir).split(/\n\s+at /)[0];
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + line);
      if (logs.length > 500) logs.shift();
    };
  }
  const t = makeTester();
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describe(err, workDir)}`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed: ${describe(err, workDir)}`;
  });

  writeFileSync(join(workDir, LEARNER), code);
  for (const [name, text] of Object.entries(step.extra ?? {})) {
    if (name.includes('..') || name.startsWith('/') || name.includes(':')) continue;
    mkdirSync(dirname(join(workDir, name)), { recursive: true });
    writeFileSync(join(workDir, name), text);
  }
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');

  const clock = createClock();
  clock.install();

  /** A supertest agent that gives up on a silent route and remembers what came back. */
  const agent = (url, quiet) =>
    Object.fromEntries(
      ['get', 'post', 'put', 'patch', 'delete', 'options'].map((method) => [
        method,
        (path) => {
          const title = `${method.toUpperCase()} ${path}`;
          const req = supertest(url)[method](path).timeout({ deadline: REQUEST_TIMEOUT_MS });
          if (!quiet)
            req.on('response', (res) => {
              if (shown.length < MAX_SHOWN) shown.push({ type: 'json', title, status: res.status, value: valueOf(res) || null });
            });
          const wait = req.then.bind(req);
          req.then = (ok, bad) =>
            wait(ok, (e) => {
              const err = e?.timeout
                ? new LabError(
                    `${title} answers`,
                    `No answer to ${title} after ${REQUEST_TIMEOUT_MS / 1000} seconds. Does a handler forget to answer, or a middleware forget next()?`,
                  )
                : e;
              if (bad) return bad(err);
              throw err;
            });
          return req;
        },
      ]),
    );

  let version = 0;
  let loadFailed = false;
  const ctx = {
    code,
    step,
    workDir,
    logs: () => logs.slice(),
    clock,
    describe: (err) => describe(err, workDir),
    show,
    async attempt(fn) {
      try {
        return { value: await fn() };
      } catch (error) {
        return { error };
      }
    },
    async serve(app, { quiet = false } = {}) {
      if (typeof app !== 'function')
        throw new LabError('Your code gives an Express app', `The checks need an Express app and got ${show(app)}. Does the function end with return app?`);
      const server = await tools.listen(app);
      open.push(server);
      return { ...server, http: agent(server.url, quiet) };
    },
    browser: () => tools.createBrowser(clock),
    async provider(options) {
      const p = await tools.createProvider(clock, options);
      open.push(p);
      return p;
    },
    key: (kid) => tools.makeKey(kid),
    unsigned: (claims, header) => tools.unsignedToken(claims, header),
    page: (html, options) => tools.readPage(html, options),
    parseSetCookie: (header) => tools.parseSetCookie(header),
    collection: (docs) => tools.createCollection(docs),
    refreshStore: () => tools.createRefreshStore(),
    async sqlite(sql) {
      const { DatabaseSync } = await import('node:sqlite');
      const db = new DatabaseSync(':memory:');
      db.exec(sql);
      return db;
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
          const line = err?.name === 'SyntaxError' ? (lineOf(err) ?? lineOfSyntaxError(join(workDir, LEARNER))) : null;
          t.fail(
            'Your code loads',
            err?.name === 'SyntaxError'
              ? `Your code has a syntax error${line ? ` on line ${line}` : ''}: ${err.message}`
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

  let spec;
  try {
    spec = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
  } catch (err) {
    return {
      checks: [{ id: 'checks', label: 'The step’s checks load', ok: false, message: String(err?.message ?? err) }],
      output: [],
    };
  }
  let timer;
  try {
    await Promise.race([
      Promise.resolve().then(() => spec.default(ctx, t)),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new LabError('It finishes in time', `Stopped after ${CHECK_TIMEOUT_MS / 1000} seconds. Is there a promise that never settles?`)),
          CHECK_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (err) {
    if (err instanceof LabError) t.fail(err.label, err.message);
    else if (err?.silent) t.fail('Every request is answered', err.message);
    else t.fail('The checks run', `Your code threw: ${describe(err, workDir)}`);
  } finally {
    clearTimeout(timer);
  }
  await Promise.race([Promise.all(open.map((s) => s.close().catch(() => {}))), new Promise((r) => setTimeout(r, 500))]);
  if (crashed) t.fail('Nothing crashed in the background', crashed);

  const output = [];
  if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
  output.push(...shown);
  return { checks: t.results, output };
}
