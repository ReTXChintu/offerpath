// The Angular plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// The learner writes TypeScript with inline templates. The plugin's service
// (services.mjs, compiler.mjs) compiles it with Angular's own compiler; an
// error there is one red line with the learner's line, as `ng build` would
// give, and nothing runs. The result is imported from the run's work folder, so
// real Angular from the pack renders it into jsdom. The step's checks.js is a
// plain ES module:
//
//   export default async function check(ctx, t) {
//     const { Counter } = await ctx.load('Counter');
//     const view = await ctx.render(Counter, { inputs: { start: 2 } });
//     await view.click('button');
//     t.equal(view.text('p'), 'Count: 3', 'One click adds one');
//   }
//
// Nothing calls detectChanges for the learner: a view changes only when Angular
// itself notices (zoneless, OnPush by default), as in an app.
//
// ctx: code, step, workDir; load(...names) (the learner's exports);
// render(Component, { inputs, on, providers, content }) → a view; host(template,
// { imports, props, providers }) → a view of a small host component made for the
// check; app(routes, url, providers) → a view with a router: go(url), url();
// http(...features) (call it before rendering) → the requests: all(), open(), urls(),
// reply(request, body), fail(request, status); configure({ providers, imports }), inject(token), run(fn) (in an injection context), reset() (a new
// TestBed); clock() (virtual time: tick(ms)); settle(); typecheck(lines) (compiles
// the learner's code with lines added to it); tests(mutants) (runs the learner's
// Vitest file on the code and on copies with a mistake planted in a given file);
// attempt(fn); sleep(ms); errors() (what nobody caught, else a red line); logs(); ng (the Angular packages, by name).
// A view: fixture, component, root; el(sel), all(sel), text(sel?), texts(sel);
// click(sel or element), type(sel, value), blur(sel), submit(sel), key(sel, key),
// set(name, value) (an input), checks() (how often each component's template was
// checked) and resetChecks().
// t: ok, pass, fail, info, equal (deep) / eq.
import { mkdirSync, writeFileSync } from 'node:fs';
import { enableCompileCache, flushCompileCache } from 'node:module';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { splitFiles } from './files.mjs';

const CHECK_TIMEOUT_MS = 12_000;
const COMPILE_TIMEOUT_MS = 40_000;
const TEMPLATE_UPDATE_START = 2;

const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const realSetImmediate = globalThis.setImmediate;
const { clearImmediate } = globalThis;

const logs = [];
/** Errors Angular's ErrorHandler was given: nobody caught them. */
const unhandled = [];
let workDirForPaths = '';
let ng;
let vitest;
let FakeTimers;
let compiled;

/** Removes the run folder's absolute paths from a message. */
function hidePaths(text) {
  let s = String(text ?? '');
  if (!workDirForPaths) return s;
  const fwd = workDirForPaths.split('\\').join('/');
  for (const p of [`file:///${fwd}/`, `file://${fwd}/`, `${workDirForPaths}\\`, `${fwd}/`])
    s = s.split(p).join('');
  return s.replace(/\bload-\d+\//g, '');
}

function show(v) {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v instanceof window.Node) return v.outerHTML?.slice(0, 200) ?? String(v.textContent);
  return inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 20, maxStringLength: 200 });
}

/** " (your code, line N)" for the learner's own frame; framework frames are dropped. */
function whereIn(err) {
  const m = /[\\/]load-\d+[\\/](?:[\w./\\-]*[\\/])?[\w.-]+\.ts:(\d+)/.exec(String(err?.stack ?? ''));
  return m ? ` (your code, line ${m[1]})` : '';
}

function describeError(err) {
  // HttpErrorResponse has an error's name and message, and is none.
  if (err && typeof err === 'object' && !(err instanceof Error) && err.name && err.message)
    return `${err.name}: ${err.message}`;
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const said = err.message
    .split(/\n\s*\n| Find more at /)[0]
    .replace(/\s*\n\s*/g, ' ')
    .replace(/^(NG)0*(\d{3,}):/, (_, ng, n) => `${ng}${n.padStart(4, '0')}:`);
  const name =
    err.name && !/^(Error|AssertionError)$/.test(err.name) && !said.startsWith(err.name)
      ? `${err.name}: `
      : '';
  return hidePaths(`${name}${said}${whereIn(err)}`);
}

/** The DOM as globals, before Angular loads. */
async function setupDom() {
  const { JSDOM, VirtualConsole } = (await import('jsdom')).default;
  const virtualConsole = new VirtualConsole();
  for (const level of ['error', 'warn', 'log', 'info'])
    virtualConsole.on(level, (...a) => console[level](...a));
  virtualConsole.on('jsdomError', (e) => {
    const error = e?.cause ?? e;
    if (!/Not implemented/.test(String(e?.message)) && !unhandled.includes(error))
      console.error(error);
  });
  const { window } = new JSDOM(
    '<!doctype html><html lang="en"><head><title>Lab</title></head><body></body></html>',
    { url: 'http://localhost/', pretendToBeVisual: true, virtualConsole },
  );
  const fromDom = new Set(['Event', 'EventTarget', 'CustomEvent', 'MessageEvent', 'navigator', 'FormData', 'File', 'Blob']);
  const own = new Set(['window', 'self', 'document', 'globalThis', 'top', 'parent', 'frames', 'undefined']);
  // Node's timers stay the global ones, so the virtual clock moves Angular and the learner's code alike.
  for (const key of Object.getOwnPropertyNames(window)) {
    if (own.has(key) || (key in globalThis && !fromDom.has(key))) continue;
    if (key === 'requestAnimationFrame' || key === 'cancelAnimationFrame') continue;
    try {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        get: () => window[key],
        set: (v) => {
          window[key] = v;
        },
      });
    } catch {
      /* a few of Node's own globals can't be redefined */
    }
  }
  for (const [key, value] of [
    ['window', window],
    ['self', window],
    ['document', window.document],
  ])
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  // Angular renders at the next animation frame or timer, whichever is first. The frame is
  // real time also under the virtual clock, so rendering never moves or needs that clock.
  globalThis.requestAnimationFrame = (run) => realSetImmediate(() => run(performance.now()));
  globalThis.cancelAnimationFrame = (id) => clearImmediate(id);
  // `window.setTimeout` in the learner's code is the same timer.
  for (const key of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'])
    Object.defineProperty(window, key, {
      configurable: true,
      get: () => globalThis[key],
      set: () => undefined,
    });
}

const PACKAGES = {
  core: '@angular/core',
  testing: '@angular/core/testing',
  interop: '@angular/core/rxjs-interop',
  common: '@angular/common',
  http: '@angular/common/http',
  httpTesting: '@angular/common/http/testing',
  forms: '@angular/forms',
  router: '@angular/router',
  routerTesting: '@angular/router/testing',
  rxjs: 'rxjs',
};

async function loadAngular() {
  await setupDom();
  const [platform, mods] = await Promise.all([
    import('@angular/platform-browser/testing'),
    Promise.all(Object.values(PACKAGES).map((p) => import(p))),
    // Templates the checks write themselves are compiled at run time.
    import('@angular/compiler'),
  ]);
  ng = Object.fromEntries(Object.keys(PACKAGES).map((k, i) => [k, mods[i]]));
  vitest = await import('vitest');
  FakeTimers = (await import('@sinonjs/fake-timers')).default;
  ng.testing.getTestBed().initTestEnvironment(
    platform.BrowserTestingModule,
    platform.platformBrowserTesting(),
    { errorOnUnknownElements: true, errorOnUnknownProperties: true },
  );
}

/** Asks the plugin's compiler (services.mjs). */
function compileSets(pipe, sets, errors = true) {
  return new Promise((resolve, reject) => {
    const gone = () =>
      reject(new Error('Angular’s compiler stopped before it answered. Press Check again.'));
    const socket = connect(pipe, () => socket.write(`${JSON.stringify({ sets, errors })}\n`));
    const timer = realSetTimeout(() => {
      reject(new Error('Angular’s compiler did not answer in time. Press Check again.'));
      socket.destroy();
    }, COMPILE_TIMEOUT_MS);
    socket.on('error', gone);
    socket.on('close', gone);
    readline.createInterface({ input: socket }).once('line', (line) => {
      realClearTimeout(timer);
      const reply = JSON.parse(line);
      if (reply.crash) reject(new Error(`Angular’s compiler failed on your code: ${reply.crash}`));
      else resolve(reply.sets);
      socket.destroy();
    });
  });
}

/** Compiles the code and loads Angular at the same time, before the run's time limit starts. */
export async function prepare(job) {
  enableCompileCache(join(job.root, 'runs', 'compile-cache'));
  process.setSourceMapsEnabled?.(true);
  const files = splitFiles(job.code);
  [compiled] = await Promise.all([
    compileSets(job.services.pipe, [{ files }]).then(
      ([set]) => set,
      (error) => ({ error }),
    ),
    loadAngular(),
  ]);
  flushCompileCache();
}

const fmt = (args) =>
  args
    .map((a) => (typeof a === 'string' ? hidePaths(a) : a instanceof Error ? describeError(a) : show(a)))
    .join(' ');

function captureConsole() {
  for (const level of ['log', 'info', 'warn', 'error', 'debug'])
    console[level] = (...args) => {
      if (level === 'error' && args[0] === 'ERROR' && args.length > 1)
        unhandled.push(args.splice(0, 2)[1]);
      const line = fmt(args);
      if (!line) return;
      if (/^Angular is running in development mode/.test(line)) return;
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + line);
      if (logs.length > 500) logs.shift();
    };
}

/** Something the learner should read as it is, with its own check label. */
class LabError extends Error {
  constructor(label, message) {
    super(message);
    this.label = label;
  }
}

/** The tester: the same methods as the in-app one, with deep equality. */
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
  };
}

const problemText = (p) => {
  const [first, ...rest] = p.message.split(/\n|\. Find more at /);
  const more = rest.map((l) => l.trim().replace(/^\d+\. /, '')).filter((l) => l && !/^https?:/.test(l))[0];
  return `line ${p.line}: ${first}${more ? ` ${more}` : ''} (${p.code})`;
};

/** The page for people: Angular's own marks left out, one element per line. */
function pretty(node, depth = 0) {
  const pad = '  '.repeat(depth);
  if (node.nodeType === 3) {
    const s = node.textContent.replace(/\s+/g, ' ').trim();
    return s ? `${pad}${s}\n` : '';
  }
  if (node.nodeType !== 1) return '';
  const tag = node.tagName.toLowerCase();
  const attrs = [...node.attributes]
    .filter((a) => !/^(ng-|_ng|jsaction|novalidate$)/.test(a.name))
    .map((a) => {
      const value =
        a.name === 'class'
          ? a.value.split(/\s+/).filter((c) => !/^ng-/.test(c)).join(' ')
          : a.value;
      return a.name === 'class' && !value ? '' : ` ${a.name}${value ? `="${value}"` : ''}`;
    })
    .join('');
  const value = tag === 'input' && node.value ? ` ← "${node.value}"` : '';
  const inner = [...node.childNodes].map((n) => pretty(n, depth + 1)).join('');
  const only = inner.trim();
  if (!inner) return `${pad}<${tag}${attrs}>${value}${/^(input|br|img|hr)$/.test(tag) ? '' : `</${tag}>`}\n`;
  if (!only.includes('\n') && only.length + depth * 2 < 80)
    return `${pad}<${tag}${attrs}>${only}</${tag}>\n`;
  return `${pad}<${tag}${attrs}>\n${inner}${pad}</${tag}>\n`;
}

/** Runs the step's checks against the learner's code. */
export async function check({ step, code, workDir, services }) {
  workDirForPaths = workDir;
  captureConsole();
  const output = [];
  let crashed = null;
  const crash = (e) => {
    crashed ??= e instanceof LabError ? e.message : describeError(e);
  };
  process.on('unhandledRejection', crash);
  process.on('uncaughtException', crash);
  process.exit = process.abort = () => {
    throw new LabError('Your code keeps running', 'The process was asked to stop (process.exit).');
  };
  const done = (checks) => {
    if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
    return { checks, output };
  };

  if (compiled.error)
    return done([
      { id: 'compile', label: 'Your code compiles', ok: false, message: compiled.error.message },
    ]);
  const errors = compiled.problems.filter((p) => p.error);
  if (errors.length) {
    const more = errors.length > 1 ? ` (and ${errors.length - 1} more, below)` : '';
    output.push({
      type: 'text',
      tone: 'error',
      text: errors.slice(0, 12).map(problemText).join('\n'),
    });
    return done([
      {
        id: 'compile',
        label: 'Your code compiles',
        ok: false,
        message: `Angular's compiler stops at ${problemText(errors[0])}${more}`,
      },
    ]);
  }
  const notes = compiled.problems.filter((p) => !p.error);
  if (notes.length)
    output.push({
      type: 'text',
      tone: 'info',
      text: `The compiler's warnings (they don't fail the step):\n${notes.slice(0, 8).map(problemText).join('\n')}`,
    });

  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, 'package.json'), '{ "type": "module" }');
  let version = 0;
  /** A compiled set as one object of exports, loaded fresh. */
  const loadSet = async (set, skip = () => false) => {
    version += 1;
    const dir = join(workDir, `load-${version}`);
    for (const f of set.files) {
      mkdirSync(dirname(join(dir, f.name)), { recursive: true });
      writeFileSync(join(dir, f.name), f.js);
    }
    const exported = {};
    try {
      for (const f of set.files)
        if (!skip(f.name))
          Object.assign(exported, await import(pathToFileURL(join(dir, f.name)).href));
    } catch (e) {
      throw new LabError('Your code loads', `Your code threw while it loaded: ${describeError(e)}`);
    }
    return exported;
  };
  /** Files that a lazy step loads itself: named in the step's lab.json `lazy`. */
  const lab = step.extra?.['lab.json'] ? JSON.parse(step.extra['lab.json']) : {};
  const isLazy = (name) => (lab.lazy ?? []).includes(name.replace(/\.js$/, '.ts'));
  const load = async (...names) => {
    const exported = await loadSet(compiled, isLazy);
    const missing = names.filter((n) => exported[n] === undefined);
    if (missing.length)
      throw new LabError(
        'Your code exports what the task asks for',
        `The checks need ${missing.join(' and ')}. Keep the name from the task, with "export" in front.`,
      );
    return exported;
  };

  const { TestBed } = ng.testing;
  let clock = null;
  /** Lets Angular's scheduler, promises and zero timers run; never calls detectChanges. */
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      if (clock) await clock.tickAsync(0);
      await new Promise((r) => realSetTimeout(r, 0));
      await new Promise((r) => realSetImmediate(r));
    }
  };
  const counts = {};
  // Angular's own profiler hook (what its DevTools use) says which template was checked.
  globalThis.ng.ɵsetProfiler((event, instance) => {
    if (event !== TEMPLATE_UPDATE_START || !instance) return;
    const name = instance.constructor?.name;
    if (name) counts[name] = (counts[name] ?? 0) + 1;
  });

  let lastView = null;
  const viewOf = (fixture, root = fixture.nativeElement) => {
    const find = (target) => {
      if (typeof target !== 'string') {
        if (target) return target;
        throw new LabError('The page has what the checks look for', 'An element the checks need is not on the page.');
      }
      const found = root.querySelector(target);
      if (!found)
        throw new LabError(
          'The page has what the checks look for',
          `Nothing on the page matches ${target}. The output below shows the page.`,
        );
      return found;
    };
    const clean = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const fire = async (target, event) => {
      find(target).dispatchEvent(event);
      await settle();
    };
    const view = {
      fixture,
      component: fixture.componentInstance,
      root,
      el: (sel) => root.querySelector(sel),
      all: (sel) => [...root.querySelectorAll(sel)],
      text: (sel) => (sel === undefined ? clean(root) : clean(root.querySelector(sel))),
      texts: (sel) => [...root.querySelectorAll(sel)].map(clean),
      click: async (target) => {
        find(target).click();
        await settle();
      },
      type: async (target, value) => {
        const field = find(target);
        if (field.type === 'checkbox') field.checked = value;
        else field.value = value;
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
        field.dispatchEvent(new window.Event('change', { bubbles: true }));
        await settle();
      },
      blur: async (target) => {
        find(target).dispatchEvent(new window.Event('focus'));
        await fire(target, new window.Event('blur'));
      },
      submit: (target = 'form') =>
        fire(target, new window.Event('submit', { bubbles: true, cancelable: true })),
      key: (target, key) =>
        fire(target, new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
      set: async (name, value) => {
        fixture.componentRef.setInput(name, value);
        await settle();
      },
      checks: () => ({ ...counts }),
      resetChecks: () => {
        for (const k of Object.keys(counts)) delete counts[k];
      },
      destroy: () => fixture.destroy(),
    };
    lastView = view;
    return view;
  };

  const configure = ({ providers = [], imports = [] } = {}) =>
    TestBed.configureTestingModule({ providers, imports });
  const makeView = async (type, { inputs = {}, on = {} } = {}) => {
    const { inputBinding, outputBinding } = ng.core;
    const fixture = TestBed.createComponent(type, {
      bindings: [
        ...Object.entries(inputs).map(([k, v]) => inputBinding(k, () => v)),
        ...Object.entries(on).map(([k, f]) => outputBinding(k, f)),
      ],
    });
    // An input the check changes later goes through setInput, which bindings refuse.
    await settle();
    return viewOf(fixture);
  };

  const ctx = {
    code,
    step,
    workDir,
    ng,
    load,
    settle,
    configure,
    inject: (token) => TestBed.inject(token),
    run: (fn) => TestBed.runInInjectionContext(fn),
    reset: () => {
      TestBed.resetTestingModule();
      for (const k of Object.keys(counts)) delete counts[k];
    },
    render: async (type, { inputs, on, providers } = {}) => {
      if (!type?.ɵcmp)
        throw new LabError(
          'The checks can show your component',
          `${type?.name || 'What the checks render'} is not a component. Does it still have its @Component?`,
        );
      if (providers) configure({ providers });
      if (!on) {
        // Plain inputs: set the way a parent's binding does, and changeable with view.set.
        const fixture = TestBed.createComponent(type);
        for (const [k, v] of Object.entries(inputs ?? {})) fixture.componentRef.setInput(k, v);
        await settle();
        return viewOf(fixture);
      }
      return makeView(type, { inputs, on });
    },
    host: async (template, { imports = [], props = {}, providers } = {}) => {
      if (providers) configure({ providers });
      class Host {
        constructor() {
          Object.assign(this, props);
        }
      }
      ng.core.Component({ selector: 'lab-host', template, imports })(Host);
      const fixture = TestBed.createComponent(Host);
      await settle();
      return viewOf(fixture);
    },
    /** Angular's own testing backend: nothing leaves the process, the check answers. */
    http: (...features) => {
      configure({
        providers: [
          ng.http.provideHttpClient(...features),
          ng.httpTesting.provideHttpClientTesting(),
        ],
      });
      const seen = [];
      const all = () => {
        for (const test of TestBed.inject(ng.httpTesting.HttpTestingController).match(() => true))
          seen.push({
            test,
            request: test.request,
            answered: false,
            // Angular also calls a finished request cancelled.
            get cancelled() {
              return test.cancelled && !this.answered;
            },
          });
        return seen;
      };
      const answer = async (r, body, options) => {
        r.answered = true;
        r.test.flush(body, options);
        await settle();
      };
      return {
        all,
        urls: () => all().map((r) => r.request.urlWithParams),
        open: () => all().filter((r) => !r.cancelled && !r.answered),
        reply: (r, body) => answer(r, body),
        fail: (r, status = 500, statusText = 'Server Error') =>
          answer(r, null, { status, statusText }),
      };
    },
    app: async (routes, url = '/', providers = []) => {
      const { provideRouter, withComponentInputBinding } = ng.router;
      configure({ providers: [provideRouter(routes, withComponentInputBinding()), ...providers] });
      const harness = await ng.routerTesting.RouterTestingHarness.create();
      const router = TestBed.inject(ng.router.Router);
      const view = viewOf(harness.fixture);
      view.router = router;
      view.go = async (to) => {
        const ok = await Promise.race([
          router.navigateByUrl(to),
          new Promise((r) => realSetTimeout(() => r('waiting'), 1500)),
        ]);
        await settle();
        return ok;
      };
      view.url = () => router.url;
      await view.go(url);
      return view;
    },
    clock: () => {
      clock ??= FakeTimers.install({
        now: Date.now(),
        toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
      });
      return {
        tick: async (ms) => {
          await clock.tickAsync(ms);
          await settle();
        },
      };
    },
    typecheck: async (lines) => {
      const files = splitFiles(code);
      const last = files.at(-1);
      const at = last.text.split('\n').length;
      const added = [...files.slice(0, -1), { ...last, text: `${last.text}\n${lines}` }];
      const [set] = await compileSets(services.pipe, [{ files: added }]);
      return set.problems.filter((p) => p.error).map((p) => ({ ...p, added: p.file === last.name && p.line > at }));
    },
    tests: async (mutants = []) => {
      const files = splitFiles(code);
      const sets = mutants.map(({ file, find, replace }) => {
        const target = files.find((f) => f.name === file);
        if (target?.text.split(find).length !== 2)
          throw new LabError(
            `${file} is as it was given`,
            `The checks plant mistakes in ${file} to see if your tests notice them, and can't find their place. Put that file back as it was (Reset) and write only the tests.`,
          );
        return {
          files: files.map((f) => (f === target ? { ...f, text: f.text.replace(find, () => replace) } : f)),
        };
      });
      const planted = sets.length ? await compileSets(services.pipe, sets, false) : [];
      const runs = [];
      for (const set of [compiled, ...planted]) {
        vitest.lab.reset();
        await loadSet(set);
        runs.push(
          await vitest.lab.run({
            setup: () => TestBed.resetTestingModule(),
            teardown: () => TestBed.resetTestingModule(),
          }),
        );
        await settle();
        // A crash a planted mistake causes is that run's failure, not the learner's.
        if (runs.length > 1) {
          crashed = null;
          unhandled.length = 0;
        }
      }
      vitest.lab.reset();
      return { results: runs[0], mutants: runs.slice(1) };
    },
    attempt: async (fn) => {
      try {
        return { value: await fn() };
      } catch (error) {
        return { error };
      }
    },
    /** The errors nobody caught so far, as text; the check has dealt with them. */
    errors: () => unhandled.splice(0).map(describeError),
    sleep: (ms) => new Promise((r) => realSetTimeout(r, ms)),
    describe: describeError,
    logs: () => logs.slice(),
  };

  let spec;
  try {
    writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? '');
    spec = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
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
        timer = realSetTimeout(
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
    await settle();
  } catch (e) {
    if (e instanceof LabError) t.fail(e.label, e.message);
    else t.fail('Your code runs', `Something went wrong: ${describeError(e)}`);
  } finally {
    realClearTimeout(timer);
  }
  if (lastView) {
    const html = [...lastView.root.childNodes].map((n) => pretty(n)).join('').trimEnd();
    output.push({
      type: 'text',
      tone: 'info',
      text: `The page at the end of the checks:\n${html.slice(0, 2500) || '(empty)'}`,
    });
  }
  clock?.uninstall();
  clock = null;
  const { error } = await ctx.attempt(() => TestBed.resetTestingModule());
  if (error && !crashed && t.results.every((r) => r.ok)) crash(error);
  if (unhandled.length) crash(unhandled[0]);
  if (crashed) t.fail('Nothing crashed', `An error nobody caught: ${crashed}`);
  return done(t.results);
}
