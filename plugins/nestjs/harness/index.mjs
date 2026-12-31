// The NestJS plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// The learner writes TypeScript with decorators. It is compiled to CommonJS
// (compile.mjs) into the run's work folder and required, so real NestJS from
// the pack runs it. The step's checks.js is compiled the same way, so a check
// may declare its own controllers and modules around the learner's code:
//
//   export default async function check(ctx, t) {
//     const { AppModule } = ctx.load('AppModule');
//     const { http } = await ctx.app(AppModule);
//     t.status(await http.get('/jobs'), 200, 'GET /jobs answers');
//   }
//
// ctx: code, step, workDir; load(...names) (the learner's exports, fresh);
// loadMutant({ file, find, replace }, ...names) (the same with a mistake planted
// in a given file: a test the learner writes must fail on it);
// app(module or metadata, { setup, override, quiet }) → { app, http, get },
// a listening Nest app on a free port of 127.0.0.1 and a supertest agent, closed
// after the checks; testing(metadata, override) → a compiled TestingModule;
// attempt(fn) → { value } or { error }; sleep(ms); logs().
// t: ok, pass, fail, info, equal (deep) / eq, status(res, code, label, why).
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire, enableCompileCache, flushCompileCache } from 'node:module';
import { dirname, join } from 'node:path';
import { inspect, isDeepStrictEqual } from 'node:util';

import {
  CompileError,
  compile,
  lineOfNodeSyntaxError,
  loadCompiler,
  splitFiles,
} from './compile.mjs';

const CHECK_TIMEOUT_MS = 12_000;
const REQUEST_TIMEOUT_MS = 2_500;
const MAX_SHOWN = 8;

let common;
let testing;
let supertest;

const logs = [];
let workDirForPaths = '';

/** Loads the compiler, Nest and supertest before the run's time limit starts. */
export async function prepare(job) {
  // V8's compiled code of Nest and the compiler, kept from one check to the next.
  if (job?.root) enableCompileCache(join(job.root, 'runs', 'compile-cache'));
  process.setSourceMapsEnabled?.(true);
  await import('reflect-metadata');
  const uses = (name) => `${job?.code}${job?.step?.checks}`.includes(name);
  [, common, testing, { default: supertest }] = await Promise.all([
    loadCompiler(),
    import('@nestjs/common'),
    import('@nestjs/testing'),
    import('supertest'),
    import('@nestjs/platform-express'),
    // Half a second to load: only for the steps that validate.
    ...(uses('class-validator') || uses('ValidationPipe')
      ? [import('class-validator'), import('class-transformer')]
      : []),
  ]);
  flushCompileCache();
}

/** Removes the run folder's absolute paths from a message. */
function hidePaths(text) {
  let s = String(text ?? '');
  if (!workDirForPaths) return s;
  const fwd = workDirForPaths.split('\\').join('/');
  for (const p of [`file:///${fwd}/`, `file://${fwd}/`, `${workDirForPaths}\\`, `${fwd}/`])
    s = s.split(p).join('');
  return s;
}

function show(v) {
  if (typeof v === 'string') return JSON.stringify(v);
  return inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 20, maxStringLength: 200 });
}

/** " (your code, line N)" for the learner's own frame; framework frames are dropped. */
function whereIn(err) {
  const m = /[\\/]load-\d+[\\/][\w./\\-]+\.ts:(\d+)/.exec(String(err?.stack ?? ''));
  return m ? ` (your code, line ${m[1]})` : '';
}

function describeError(err) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  if (err.code === 'ERR_ASSERTION' && err.generatedMessage)
    return `the assertion failed: expected ${show(err.expected)}, got ${show(err.actual)}${whereIn(err)}`;
  // Nest's own errors are long: the first paragraph says what is missing.
  const said = err.message.split(/\n\s*\n/)[0].replace(/\s*\n\s*/g, ' ');
  const name =
    err.name && err.name !== 'Error' && !said.startsWith(err.name) ? `${err.name}: ` : '';
  return hidePaths(`${name}${said}${whereIn(err)}`);
}

const fmt = (args) =>
  args
    .map((a) => (typeof a === 'string' ? hidePaths(a) : a instanceof Error ? describeError(a) : show(a)))
    .join(' ');

function log(line) {
  logs.push(line);
  if (logs.length > 500) logs.shift();
}

/** What Nest logs about itself while it starts: not the learner's. */
const NEST_OWN = new Set([
  'NestFactory',
  'NestApplication',
  'NestApplicationContext',
  'InstanceLoader',
  'RoutesResolver',
  'RouterExplorer',
]);

/** Nest's Logger, into the output panel. */
const labLogger = Object.fromEntries(
  ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'].map((level) => [
    level,
    (message, ...rest) => {
      const context = typeof rest.at(-1) === 'string' ? rest.at(-1) : '';
      if (NEST_OWN.has(context) && level !== 'error' && level !== 'fatal') return;
      const tag = level === 'log' ? '' : `[${level}] `;
      const more = rest.filter((r) => typeof r === 'object' && r !== null);
      log(`${tag}${context ? `[${context}] ` : ''}${fmt([message, ...more])}`);
    },
  ]),
);

function captureConsole() {
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) =>
      log((level === 'log' || level === 'info' ? '' : `[${level}] `) + fmt(args));
  }
  // An app the learner builds itself logs through Nest's own console logger.
  for (const stream of [process.stdout, process.stderr])
    stream.write = (text, encoding, done) => {
      for (const line of String(text).split('\n')) {
        if (!line.trim() || /^\s+at /.test(line)) continue;
        if (/Warning: |--trace-warnings/.test(line)) continue;
        const own = /^\[Nest\] .*?\b(LOG|ERROR|WARN|DEBUG|VERBOSE|FATAL)\s+(\[(\w+)\] .*)$/.exec(line);
        if (own && own[1] === 'LOG' && NEST_OWN.has(own[3])) continue;
        log(hidePaths(own ? `${own[1] === 'LOG' ? '' : `[${own[1].toLowerCase()}] `}${own[2]}` : line));
      }
      (typeof encoding === 'function' ? encoding : done)?.();
      return true;
    };
}

/** Something the learner should read as it is, with its own check label. */
class LabError extends Error {
  constructor(label, message) {
    super(message);
    this.label = label;
  }
}

/** The tester: the same methods as the in-app one, with deep equality, and `status`. */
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
    ok: (cond, label, failMessage) =>
      add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info }),
    equal,
    eq: equal,
    status: (res, code, label, why) =>
      res.status === code
        ? add({ label, ok: true })
        : add({
            label,
            ok: false,
            expected: `status ${code}`,
            got: `status ${res.status} ${bodyOf(res)}`,
            message: `Expected status ${code}, got ${res.status}.${why ? ` ${why}` : ''}`,
          }),
  };
}

/** The response's body for people: JSON as a value, plain text as text. */
const valueOf = (res) => (/json/.test(res.headers?.['content-type'] ?? '') ? res.body : res.text);
const bodyOf = (res) => show(valueOf(res) ?? '').slice(0, 300);

/** Runs the step's checks against the learner's code. */
export async function check({ step, code, workDir }) {
  workDirForPaths = workDir;
  captureConsole();
  const output = [];
  const shown = [];
  const open = [];
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describeError(err)}`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed: ${describeError(err)}`;
  });
  // NestFactory ends the process when an app can't start; here that is a red line.
  const realExit = process.exit;
  process.exit = process.abort = () => {
    throw new LabError('Your code keeps running', 'The process was asked to stop (process.exit).');
  };

  mkdirSync(workDir, { recursive: true });
  // The compiled files are CommonJS, whatever package.json is above them.
  writeFileSync(join(workDir, 'package.json'), '{ "type": "commonjs" }');
  const require = createRequire(join(workDir, 'index.js'));
  const done = (checks) => {
    process.exit = realExit;
    if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
    return { checks, output };
  };

  const files = splitFiles(code);
  const compileAll = (list) =>
    list.map((f) => ({
      name: f.name.replace(/\.ts$/, '.js'),
      js: compile(f.text, f.name.split('/').pop()),
    }));
  let compiled;
  try {
    compiled = compileAll(files);
  } catch (e) {
    if (!(e instanceof CompileError)) throw e;
    const message = `Your code has a ${e.message}`;
    output.push({ type: 'text', tone: 'error', text: message });
    return done([{ id: 'load', label: 'Your code loads', ok: false, message }]);
  }

  let version = 0;
  /** A set of compiled files as one object of exports, loaded fresh; every name asked for must be there. */
  const loadFiles = (set, names) => {
    version += 1;
    const dir = join(workDir, `load-${version}`);
    for (const f of set) {
      mkdirSync(dirname(join(dir, f.name)), { recursive: true });
      writeFileSync(join(dir, f.name), f.js);
    }
    const exported = {};
    try {
      for (const f of set) Object.assign(exported, require(join(dir, f.name)));
    } catch (e) {
      const line = e instanceof SyntaxError ? lineOfNodeSyntaxError(e) : null;
      throw new LabError(
        'Your code loads',
        line
          ? `Your code has a syntax error on line ${line}: ${e.message}`
          : `Your code threw while it loaded: ${describeError(e)}`,
      );
    }
    const missing = names.filter((n) => exported[n] === undefined);
    if (missing.length)
      throw new LabError(
        'Your code exports what the task asks for',
        `The checks need ${missing.join(' and ')}. Keep the name from the task, with "export" in front.`,
      );
    return exported;
  };
  const load = (...names) => loadFiles(compiled, names);
  /**
   * The learner's files with one mistake planted in a file they were given: for
   * the steps where the learner writes the test, and the test has to notice.
   */
  const loadMutant = ({ file, find, replace }, ...names) => {
    const target = files.find((f) => f.name === file);
    if (target?.text.split(find).length !== 2)
      throw new LabError(
        `${file} is as it was given`,
        `The checks plant mistakes in ${file} to see if your test notices them, and can't find their place. Put that file back as it was (Reset) and write only the test.`,
      );
    const changed = files.map((f) => (f === target ? { ...f, text: f.text.replace(find, () => replace) } : f));
    return loadFiles(compileAll(changed), names);
  };

  const metadataOf = (m) => (typeof m === 'function' ? { imports: [m] } : m);
  const start = async (fn) => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof LabError) throw e;
      throw Object.assign(new LabError('Nest starts your app', `Nest could not start it: ${describeError(e)}`), {
        cause: e,
      });
    }
  };
  const compileModule = async (metadata, override) => {
    common.Logger.overrideLogger(labLogger);
    let builder = testing.Test.createTestingModule(metadataOf(metadata)).setLogger(labLogger);
    if (override) builder = override(builder) ?? builder;
    const ref = await builder.compile();
    open.push(ref);
    return ref;
  };

  /** A supertest agent that gives up on a silent route and remembers what came back. */
  const agent = (server, quiet) =>
    Object.fromEntries(
      ['get', 'post', 'put', 'patch', 'delete'].map((method) => [
        method,
        (path) => {
          const title = `${method.toUpperCase()} ${path}`;
          const req = supertest(server)[method](path).timeout({ deadline: REQUEST_TIMEOUT_MS });
          if (!quiet)
            req.on('response', (res) => {
              if (shown.length < MAX_SHOWN)
                shown.push({ type: 'json', title, status: res.status, value: valueOf(res) ?? null });
            });
          const send = req.then.bind(req);
          req.then = (ok, bad) =>
            send(ok, (e) => {
              const err = e?.timeout
                ? new LabError(
                    `${title} answers`,
                    `No answer to ${title} after ${REQUEST_TIMEOUT_MS / 1000} seconds. Does something wait forever, or a middleware not call next()?`,
                  )
                : e;
              if (bad) return bad(err);
              throw err;
            });
          return req;
        },
      ]),
    );

  const ctx = {
    code,
    step,
    workDir,
    load,
    loadMutant,
    testing: (metadata, override) => start(() => compileModule(metadata, override)),
    app: (metadata, { setup, override, quiet } = {}) =>
      start(async () => {
        const ref = await compileModule(metadata, override);
        const app = ref.createNestApplication();
        open.push(app);
        await setup?.(app);
        await app.listen(0, '127.0.0.1');
        return {
          app,
          http: agent(app.getHttpServer(), quiet),
          get: (token) => app.get(token, { strict: false }),
        };
      }),
    attempt: async (fn) => {
      try {
        return { value: await fn() };
      } catch (error) {
        return { error };
      }
    },
    describe: describeError,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    logs: () => logs.slice(),
  };

  let spec;
  try {
    writeFileSync(join(workDir, 'checks.js'), compile(step.checks ?? '', 'checks.ts'));
    spec = require(join(workDir, 'checks.js'));
  } catch (e) {
    return done([
      { id: 'checks', label: 'The step’s checks load', ok: false, message: describeError(e) },
    ]);
  }

  const t = makeTester();
  let timer;
  try {
    await Promise.race([
      spec.default(ctx, t),
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new LabError(
                'The checks finish',
                `The checks waited ${CHECK_TIMEOUT_MS / 1000} seconds and gave up. Is a promise never resolving?`,
              ),
            ),
          CHECK_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (e) {
    if (e instanceof LabError) t.fail(e.label, e.message);
    else t.fail('Your code runs', `Something went wrong while checking: ${describeError(e)}`);
  } finally {
    clearTimeout(timer);
  }
  for (const o of open.reverse())
    await Promise.race([o.close().catch(() => {}), new Promise((r) => setTimeout(r, 500))]);
  if (crashed) t.fail('Nothing crashed', crashed);
  output.push(...shown);
  return done(t.results);
}
