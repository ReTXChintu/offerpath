// The Vue plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// The learner writes real .vue files (and .ts files beside them). The plugin's
// service (services.mjs, compiler.mjs) compiles them with Vue's own compiler
// and checks the types, the template's too; an error there is one red line with
// the learner's line, and nothing runs. The result is imported from the run's
// work folder, so real Vue from the pack renders it into jsdom. The step's
// checks.js is a plain ES module:
//
//   export default async function check(ctx, t) {
//     const { Counter } = await ctx.load('Counter');
//     const view = await ctx.render(Counter, { props: { start: 2 } });
//     await view.click('button');
//     t.equal(view.text('p'), 'Count: 3', 'One click adds one');
//   }
//
// Nothing re-renders for the learner: a page changes only when Vue itself
// notices, so a lost ref or a mutated shallowRef is a stale page here too.
//
// ctx: code, step, workDir; load(...names) (Name.vue is `Name`, and every export of
// the .ts files is itself); render(Component, { props, slots, on, provide, plugins,
// components }) → a view; host(template, { components, state, plugins, provide }) → a
// view of a small parent made for the check, `view.state` is its reactive state;
// setup(fn, { provide, plugins }) → { result, unmount } (a composable in a bare
// component); app(router, url, { App, plugins }) → a view with go(url), url(), router;
// pinia() (a fresh one, active); http() → the requests of fetch: all(), open(), urls(),
// reply(request, body, status), fail(request, status), drop(request) (the network died);
// clock() (virtual time: tick(ms)); settle(); tests(mutants) (runs the learner's Vitest
// file on the code and on copies with a mistake planted in a given file); attempt(fn);
// sleep(ms); until(fn) (real time, for a lazy file); errors() (what nobody caught, else a red line); warnings() (Vue's); logs();
// vue, router, stores (Vue Router and Pinia), utils (Vue Test Utils).
// A view: wrapper, root; el(sel), all(sel), text(sel?), texts(sel), value(sel);
// click(sel or element), type(sel, value) (any field), blur(sel), submit(sel),
// key(sel, key), set(props), emitted(name), renders() (how often each component
// rendered), resetRenders(), unmount().
// t: ok, pass, fail, info, equal (deep) / eq.
import { mkdirSync, writeFileSync } from 'node:fs';
import { enableCompileCache, flushCompileCache } from 'node:module';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { splitFiles } from './files.mjs';

const CHECK_TIMEOUT_MS = 17_000;
const COMPILE_TIMEOUT_MS = 40_000;

const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const realSetImmediate = globalThis.setImmediate;
const { clearImmediate } = globalThis;

const logs = [];
const warnings = [];
/** Errors nobody caught: Vue's errorHandler was given them, or a listener threw. */
const unhandled = [];
/** How often each component rendered. */
const counts = {};
let workDirForPaths = '';
let vue;
let router;
let stores;
let utils;
let vitest;
let FakeTimers;
let compiled;
let unmountAll = () => undefined;
/** The compiler's process, for the harness's own tests. */
let compilerPid;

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
  if (vue.isRef(v)) return `a ref of ${show(v.value)}`;
  if (vue.isProxy(v)) return show(vue.toRaw(v));
  if (v instanceof window.Node) return v.outerHTML?.slice(0, 200) ?? String(v.textContent);
  return inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 20, maxStringLength: 200 });
}

/** " (your code, line N)" for the learner's own frame; framework frames are dropped. */
function whereIn(err) {
  // The compiler's source maps call the learner's files /lab/s0/<name> (s1… for planted mistakes).
  const m = /[\\/]lab[\\/]s\d+[\\/][\w./\\-]+\.(?:ts|vue):(\d+)/.exec(String(err?.stack ?? ''));
  return m ? ` (your code, line ${m[1]})` : '';
}

function describeError(err) {
  if (!(err instanceof Error) && !(err?.name && err?.message))
    return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const said = String(err.message)
    .split(/\n\s*\n/)[0]
    .replace(/\s*\n\s*/g, ' ');
  const name =
    err.name && !/^(Error|AssertionError)$/.test(err.name) && !said.startsWith(err.name)
      ? `${err.name}: `
      : '';
  return hidePaths(`${name}${said}${whereIn(err)}`);
}

/** The DOM as globals, before Vue loads. */
async function setupDom() {
  const { JSDOM, VirtualConsole } = (await import('jsdom')).default;
  const virtualConsole = new VirtualConsole();
  for (const level of ['error', 'warn', 'log', 'info'])
    virtualConsole.on(level, (...a) => console[level](...a));
  virtualConsole.on('jsdomError', (e) => {
    const error = e?.cause ?? e;
    if (/Not implemented/.test(String(e?.message)) || unhandled.includes(error)) return;
    // Thrown in a listener that isn't Vue's.
    if (e?.cause || e?.type === 'unhandled-exception') unhandled.push(error);
    else console.error(error);
  });
  const { window } = new JSDOM(
    '<!doctype html><html lang="en"><head><title>Lab</title></head><body></body></html>',
    { url: 'http://localhost/', pretendToBeVisual: true, virtualConsole },
  );
  const fromDom = new Set(['Event', 'EventTarget', 'CustomEvent', 'MessageEvent', 'navigator', 'FormData', 'File', 'Blob', 'AbortController', 'AbortSignal']);
  const own = new Set(['window', 'self', 'document', 'globalThis', 'top', 'parent', 'frames', 'undefined']);
  // Node's timers stay the global ones, so the virtual clock moves the learner's code.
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
  // Real time also under the virtual clock, so rendering never moves or needs that clock.
  globalThis.requestAnimationFrame = (run) => realSetImmediate(() => run(performance.now()));
  globalThis.cancelAnimationFrame = (id) => clearImmediate(id);
  // `window.setTimeout` in the learner's code is the same timer.
  for (const key of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'])
    Object.defineProperty(window, key, {
      configurable: true,
      get: () => globalThis[key],
      set() {},
    });
}

async function loadVue() {
  await setupDom();
  [vue, router, stores, utils, vitest, { default: FakeTimers }] = await Promise.all([
    import('vue'),
    import('vue-router'),
    import('pinia'),
    import('@vue/test-utils'),
    import('vitest'),
    import('@sinonjs/fake-timers'),
  ]);
  utils.enableAutoUnmount((run) => {
    unmountAll = run;
  });
  const count = (vm) => {
    const type = vm.$.type;
    const name = type.name ?? type.__name;
    // Not the checks' own parents, nor Vue's and the router's components.
    if (name && (type.__file || !/^(VTU_ROOT|Lab\w+|Router\w+|KeepAlive|Base\w+|Transition\w*)$/.test(name)))
      counts[name] = (counts[name] ?? 0) + 1;
  };
  utils.config.global.mixins = [
    {
      beforeMount() {
        count(this);
      },
      beforeUpdate() {
        count(this);
      },
    },
  ];
  utils.config.global.config = { errorHandler: (error) => void unhandled.push(error) };
  // Transitions and teleports as in an app, not as stubs.
  utils.config.global.stubs = {};
  globalThis.fetch = async (url) => {
    throw new TypeError(`The lab has no network (${url}).`);
  };
}

/** Asks the plugin's compiler (services.mjs). */
function compileSets(pipe, sets, errors = true) {
  return new Promise((resolve, reject) => {
    const gone = () =>
      reject(new Error('Vue’s compiler stopped before it answered. Press Check again.'));
    const socket = connect(pipe, () => socket.write(`${JSON.stringify({ sets, errors })}\n`));
    const timer = realSetTimeout(() => {
      reject(new Error('Vue’s compiler did not answer in time. Press Check again.'));
      socket.destroy();
    }, COMPILE_TIMEOUT_MS);
    socket.on('error', gone);
    socket.on('close', gone);
    readline.createInterface({ input: socket }).once('line', (line) => {
      realClearTimeout(timer);
      const reply = JSON.parse(line);
      compilerPid = reply.pid;
      if (reply.crash) reject(new Error(`Vue’s compiler failed on your code: ${reply.crash}`));
      else resolve(reply.sets);
      socket.destroy();
    });
  });
}

/** Compiles the code and loads Vue at the same time, before the run's time limit starts. */
export async function prepare(job) {
  enableCompileCache(join(job.root, 'runs', 'compile-cache'));
  process.setSourceMapsEnabled?.(true);
  const files = splitFiles(job.code);
  [compiled] = await Promise.all([
    compileSets(job.services.pipe, [{ files }]).then(
      ([set]) => set,
      (error) => ({ error }),
    ),
    loadVue(),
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
      let line;
      if (/^\[Vue warn\]/.test(String(args[0]))) {
        // Vue adds the values it warns about and where: the first line and the component say enough.
        const at = args.map(String).find((a) => /^\s*at </.test(a) || /\n\s*at </.test(a));
        const where = /<(\w+)/.exec(at ?? args.slice(1).join(' '))?.[1];
        line = `${String(args[0]).split('\n')[0].trim()}${where ? ` (in ${where})` : ''}`;
        // Each warning once: a list repeats it for every row and every render.
        if (!warnings.includes(line)) logs.push(line);
        warnings.push(line);
        return;
      }
      line = fmt(args);
      if (!line) return;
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
  /** Reactive proxies are compared by what they hold. */
  const plain = (v) => {
    const raw = vue.toRaw(v);
    if (Array.isArray(raw)) return raw.map(plain);
    if (raw && Object.getPrototypeOf(raw) === Object.prototype)
      return Object.fromEntries(Object.entries(raw).map(([k, x]) => [k, plain(x)]));
    return raw;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(plain(actual), plain(expected))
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

/** TypeScript's words about a template, without the names of Vue's own types. */
function problemText(p) {
  let [message, ...rest] = p.message.split('\n').map((l) => l.trim());
  const own = /^Property '(\w+)' does not exist on type '(?:ComponentPublicInstance|CreateComponentPublicInstance|\{\}|\{ \$)/.exec(message);
  if (own)
    message = /^[A-Z]/.test(own[1])
      ? `'${own[1]}' is not a component this file knows. Is it imported, and spelled the same?`
      : `'${own[1]}' is used in the template, but this component has nothing with that name.`;
  const directive = /^Property 'v([A-Z]\w*)' does not exist on type 'GlobalDirectives'/.exec(message);
  if (directive) message = `There is no directive v-${directive[1].toLowerCase()} here.`;
  message = message
    .replace(/^Object literal may only specify known properties, (and|but) /, '')
    .replace(/ & (?:VNodeProps|AllowedComponentProps|ComponentCustomProps|ReservedProps)\b/g, '');
  const why = rest.find((l) => /^(Property|Type) /.test(l));
  if (/^Argument of type/.test(message) && why)
    message = why.replace(/^Property '(\w+)' is missing in type .*$/, "The prop '$1' is required, and it isn't given.");
  return `line ${p.line}: ${message}${/^Vue$/.test(p.code) ? '' : ` (${p.code})`}`;
}

/** The page for people: Vue's own marks left out, one element per line. */
function pretty(node, depth = 0) {
  const pad = '  '.repeat(depth);
  if (node.nodeType === 3) {
    const s = node.textContent.replace(/\s+/g, ' ').trim();
    return s ? `${pad}${s}\n` : '';
  }
  if (node.nodeType !== 1) return '';
  const tag = node.tagName.toLowerCase();
  const attrs = [...node.attributes]
    .filter((a) => !/^data-v-/.test(a.name))
    .map((a) => {
      const { value } = a;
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
  const errors = compiled.problems;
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
        message: `The compiler stops at ${problemText(errors[0])}${more}`,
      },
    ]);
  }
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
      for (const f of set.files) {
        // Name.vue is three files, the last one with the component (compiler.mjs).
        if (/\.vue\.(script|render)\.js$/.test(f.name) || skip(f.name)) continue;
        const { default: component, ...rest } = await import(pathToFileURL(join(dir, f.name)).href);
        Object.assign(exported, rest);
        if (f.name.endsWith('.vue.js')) exported[f.name.replace(/^.*\/|\.vue\.js$/g, '')] = component;
      }
    } catch (e) {
      throw new LabError('Your code loads', `Your code threw while it loaded: ${describeError(e)}`);
    }
    return exported;
  };
  /** Files that a lazy step loads itself: named in the step's lab.json `lazy`. */
  const lab = step.extra?.['lab.json'] ? JSON.parse(step.extra['lab.json']) : {};
  const isLazy = (name) => (lab.lazy ?? []).includes(name.replace(/\.js$/, '').replace(/(?<!\.vue)$/, '.ts'));
  const load = async (...names) => {
    const exported = await loadSet(compiled, isLazy);
    const missing = names.filter((n) => exported[n] === undefined);
    if (missing.length)
      throw new LabError(
        'Your code exports what the task asks for',
        `The checks need ${missing.map((n) => (/^[A-Z]/.test(n) ? `${n} (${n}.vue)` : n)).join(' and ')}. Keep the names from the task: a component is its file's name, and anything in a .ts file has "export" in front.`,
      );
    return exported;
  };

  let clock = null;
  /** Lets Vue's scheduler, promises and zero timers run; never forces a render. */
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      if (clock) await clock.tickAsync(0);
      await new Promise((r) => realSetTimeout(r, 0));
      await new Promise((r) => realSetImmediate(r));
    }
  };
  // Vue drops an event that began in the millisecond its listener was added in. Under the
  // virtual clock every event would: this says "later" before anybody hears of it.
  for (const type of ['click', 'input', 'change', 'focusin', 'focusout', 'submit', 'keydown', 'keyup', 'mouseover'])
    window.addEventListener(
      type,
      (e) => {
        e._vts = Infinity;
      },
      true,
    );
  const resetRenders = () => {
    for (const k of Object.keys(counts)) delete counts[k];
  };

  let lastView = null;
  const viewOf = (wrapper, root, state) => {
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
      wrapper,
      root,
      state,
      el: (sel) => root.querySelector(sel),
      all: (sel) => [...root.querySelectorAll(sel)],
      text: (sel) => (sel === undefined ? clean(root) : clean(root.querySelector(sel))),
      texts: (sel) => [...root.querySelectorAll(sel)].map(clean),
      value: (sel) => find(sel).value,
      click: async (target) => {
        find(target).click();
        await settle();
      },
      type: async (target, value) => {
        const field = find(target);
        if (field.type === 'checkbox' || field.type === 'radio') field.checked = value;
        else field.value = value;
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
        field.dispatchEvent(new window.Event('change', { bubbles: true }));
        await settle();
      },
      blur: async (target) => {
        const field = find(target);
        field.dispatchEvent(new window.FocusEvent('focus'));
        field.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
        field.dispatchEvent(new window.FocusEvent('blur'));
        await fire(field, new window.FocusEvent('focusout', { bubbles: true }));
      },
      submit: (target = 'form') =>
        fire(target, new window.Event('submit', { bubbles: true, cancelable: true })),
      key: (target, key) =>
        fire(target, new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
      set: async (props) => {
        await wrapper.setProps(props);
        await settle();
      },
      /** What the component emitted under this name: the payloads, one list per event. */
      emitted: (name) => wrapper.emitted(name) ?? [],
      renders: () => ({ ...counts }),
      resetRenders,
      unmount: async () => {
        wrapper.unmount();
        await settle();
      },
    };
    lastView = view;
    return view;
  };

  const mountIn = (component, { props, slots, on = {}, provide, plugins, components } = {}, state) => {
    const root = document.createElement('div');
    document.body.append(root);
    const listeners = Object.fromEntries(
      Object.entries(on).map(([k, f]) => [`on${k[0].toUpperCase()}${k.slice(1)}`, f]),
    );
    const wrapper = utils.mount(component, {
      props: { ...props, ...listeners },
      slots,
      attachTo: root,
      global: { provide, plugins, components },
    });
    return viewOf(wrapper, root, state);
  };
  const isComponent = (c) =>
    typeof c === 'function' || (c && typeof c === 'object' && Boolean(c.render || c.setup || c.template));

  /** `fetch` that answers when the check says so. */
  const http = () => {
    const seen = [];
    globalThis.fetch = window.fetch = (input, init = {}) => {
      const url = String(input?.url ?? input);
      const { signal } = init;
      const request = {
        url,
        method: (init.method ?? input?.method ?? 'GET').toUpperCase(),
        headers: Object.fromEntries(new Headers(init.headers ?? input?.headers ?? {})),
        body: typeof init.body === 'string' ? parse(init.body) : init.body,
        cancelled: false,
        answered: false,
      };
      seen.push(request);
      return new Promise((resolve, reject) => {
        const abort = () => {
          if (request.answered) return;
          request.cancelled = true;
          reject(signal.reason);
        };
        if (signal?.aborted) return abort();
        signal?.addEventListener('abort', abort);
        request.resolve = resolve;
        request.reject = reject;
      });
    };
    const parse = (text) => {
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    };
    const answer = async (request, act) => {
      if (!request) throw new LabError('The request the checks wait for is sent', 'The checks wanted to answer a request, and there is none.');
      if (!request.cancelled) {
        request.answered = true;
        act();
      }
      await settle();
    };
    return {
      all: () => seen,
      urls: () => seen.map((r) => r.url),
      open: () => seen.filter((r) => !r.cancelled && !r.answered),
      reply: (r, body, status = 200) => answer(r, () => r.resolve(Response.json(body ?? null, { status }))),
      fail: (r, status = 500) =>
        answer(r, () => r.resolve(Response.json({ message: 'Server error' }, { status }))),
      drop: (r) => answer(r, () => r.reject(new TypeError('Failed to fetch'))),
    };
  };

  const ctx = {
    code,
    step,
    workDir,
    vue,
    router,
    stores,
    utils,
    load,
    settle,
    http,
    render: async (component, options) => {
      if (!isComponent(component))
        throw new LabError(
          'The checks can show your component',
          'What the checks render is not a component. Does the file still have its <template> or <script setup>?',
        );
      const view = mountIn(component, options);
      await settle();
      return view;
    },
    host: async (template, { components, state = {}, ...options } = {}) => {
      const shared = vue.reactive(state);
      const view = mountIn(
        { name: 'LabHost', template, components, setup: () => vue.toRefs(shared) },
        options,
        shared,
      );
      await settle();
      return view;
    },
    setup: async (fn, options) => {
      let result;
      const view = mountIn(
        {
          name: 'LabHost',
          setup() {
            result = fn();
            return () => null;
          },
        },
        options,
      );
      await settle();
      lastView = null;
      return { result, unmount: view.unmount };
    },
    pinia: () => {
      const pinia = stores.createPinia();
      stores.setActivePinia(pinia);
      return pinia;
    },
    app: async (theRouter, url = '/', { App, plugins = [], ...options } = {}) => {
      if (typeof theRouter?.push !== 'function')
        throw new LabError('The checks get a router', 'What the task asks for did not give a router (createRouter).');
      const go = async (to) => {
        const said = await Promise.race([
          theRouter.push(to).then(
            (failure) => failure ?? 'arrived',
            (error) => ({ error }),
          ),
          new Promise((r) => realSetTimeout(() => r('waiting'), 1500)),
        ]);
        await settle();
        return said;
      };
      const first = await go(url);
      const view = mountIn(App ?? { name: 'LabApp', template: '<RouterView />' }, {
        ...options,
        plugins: [theRouter, ...plugins],
      });
      await settle();
      return Object.assign(view, {
        first,
        go,
        router: theRouter,
        url: () => theRouter.currentRoute.value.fullPath,
      });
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
        /** Timers and intervals still waiting. */
        waiting: () => clock.countTimers(),
      };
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
        const clean = () => {
          unmountAll();
          document.body.replaceChildren();
        };
        runs.push(await vitest.lab.run({ setup: clean, teardown: clean }));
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
    warnings: () => warnings.slice(),
    sleep: (ms) => new Promise((r) => realSetTimeout(r, ms)),
    /** Waits in real time (a lazy file being imported) until `fn` is true; false after `ms`. */
    until: async (fn, ms = 3000) => {
      for (let i = 0; i < ms / 20; i++) {
        if (fn()) return true;
        await new Promise((r) => realSetTimeout(r, 20));
        await settle();
      }
      return Boolean(fn());
    },
    describe: describeError,
    logs: () => logs.slice(),
    compiler: compilerPid,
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
  const { error } = await ctx.attempt(() => unmountAll());
  if (error && !crashed && t.results.every((r) => r.ok)) crash(error);
  if (unhandled.length) crash(unhandled[0]);
  if (crashed) t.fail('Nothing crashed', `An error nobody caught: ${crashed}`);
  return done(t.results);
}
