// The React plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// The learner writes a JSX module. It is compiled with esbuild (the automatic
// JSX runtime) and imported from the run's work folder, so `import … from
// 'react'` resolves to the pack's React 19. The DOM is jsdom, set up as
// globals before React Testing Library loads. No Vitest: the step's checks.js
// calls RTL itself.
//
// checks.js (compiled the same way, so it may use JSX):
//
//   export default async function check(ctx, t) {
//     const { default: Counter } = await ctx.load();
//     ctx.rtl.render(<Counter />);
//     await ctx.user.click(ctx.rtl.screen.getByRole('button', { name: '+1' }));
//     t.ok(ctx.rtl.screen.getByText('Count: 1'), 'One click adds one');
//   }
//
// ctx: code, step, workDir, load(), rtl (render, screen, fireEvent, waitFor,
// act, within, cleanup, prettyDOM), user (user-event, set up per check),
// React, renders() / resetRenders() (the counts learner code reports through
// `import { countRender } from './track.js'`), sleep(ms), logs(), show(label,
// node). t: ok, pass, fail, info, equal (deep) / eq, verdict.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { format, inspect, isDeepStrictEqual } from 'node:util';

const CHECK_TIMEOUT_MS = 20_000;
const LEARNER_FILE = 'your-code.jsx';

let esbuild;
let React;
let rtl;
let userEvent;
let dom;

const logs = [];
let workDirForPaths = '';

/** Removes the run folder's absolute paths from a message. */
function hidePaths(text) {
  let s = String(text ?? '');
  if (!workDirForPaths) return s;
  const fwd = workDirForPaths.split('\\').join('/');
  for (const p of [`file:///${fwd}/`, `file://${fwd}/`, `${workDirForPaths}\\`, `${fwd}/`])
    s = s.split(p).join('');
  return s;
}

/** "(your code, line N)" for the learner's frames; framework frames dropped. */
function shortStack(err) {
  const lines = String(err?.stack ?? '').split('\n');
  const mine = lines
    .map((l) => /your-code\.jsx:(\d+)/.exec(l))
    .filter(Boolean)
    .map((m) => Number(m[1]));
  return mine.length ? ` (your code, line ${mine[0]})` : '';
}

function describeError(err) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const name = err.name && err.name !== 'Error' && !err.message.startsWith(err.name) ? `${err.name}: ` : '';
  return hidePaths(`${name}${err.message}${shortStack(err)}`);
}

function show(v) {
  if (typeof v === 'string') return JSON.stringify(v);
  return inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 20, maxStringLength: 200 });
}

/** The DOM as globals, the way jsdom-global does, before React and RTL load. */
async function setupDom() {
  const { JSDOM, VirtualConsole } = await import('jsdom');
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('error', (...a) => console.error(...a));
  virtualConsole.on('warn', (...a) => console.warn(...a));
  virtualConsole.on('log', (...a) => console.log(...a));
  virtualConsole.on('jsdomError', (e) => {
    // React reports uncaught render errors through window "error" events; the checks see those.
    if (!/Uncaught \[/.test(String(e?.message))) console.error(e?.message ?? String(e));
  });
  dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { window } = dom;
  // DOM classes jsdom must own even where Node has its own (events made in the DOM).
  const override = new Set([
    'Event',
    'EventTarget',
    'CustomEvent',
    'MessageEvent',
    'navigator',
    'FormData',
    'File',
    'Blob',
  ]);
  const own = new Set(['window', 'self', 'document', 'globalThis', 'top', 'parent', 'frames']);
  for (const key of Object.getOwnPropertyNames(window)) {
    if (own.has(key) || (key in globalThis && !override.has(key))) continue;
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
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
}

/** Loads jsdom, React, RTL and esbuild before the run's time limit starts. */
export async function prepare() {
  process.setSourceMapsEnabled?.(true);
  await setupDom();
  esbuild = await import('esbuild');
  React = (await import('react')).default;
  await import('react-dom/client');
  rtl = await import('@testing-library/react');
  userEvent = (await import('@testing-library/user-event')).default;
}

const fmt = (args) => {
  // React writes its warnings printf-style ("%s"): fill them in.
  if (typeof args[0] === 'string' && /%[sdifoOc]/.test(args[0]))
    return hidePaths(format(...args.map((a) => (a instanceof Error ? describeError(a) : a))));
  return args
    .map((a) => (typeof a === 'string' ? hidePaths(a) : a instanceof Error ? describeError(a) : show(a)))
    .join(' ');
};

function captureConsole() {
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) => {
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + fmt(args));
      if (logs.length > 500) logs.shift();
    };
  }
}

/** JSX → an ES module (inline source map, so stack lines point at the editor). */
async function compile(source, sourcefile) {
  const r = await esbuild.transform(source, {
    loader: 'jsx',
    jsx: 'automatic',
    format: 'esm',
    target: 'node22',
    sourcemap: 'inline',
    sourcefile,
  });
  return r.code;
}

class LoadError extends Error {}

function syntaxMessage(e, what) {
  const first = e?.errors?.[0];
  if (first?.location)
    return `${what} has a syntax error on line ${first.location.line}: ${first.text}${
      first.location.lineText ? ` (${first.location.lineText.trim().slice(0, 80)})` : ''
    }`;
  return `${what} has a syntax error: ${e?.message ?? e}`;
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
    verdict: (v, label) =>
      add(
        v && v.ok
          ? { label: label ?? 'Correct', ok: true, ...(v.message ? { message: v.message } : {}) }
          : { label: label ?? 'Correct', ok: false, message: (v && v.message) || 'The check failed.' },
      ),
  };
}

const TRACK = `// Written by the React plugin's harness: render counts for the checks.
export const renders = {};
export function countRender(name) {
  renders[name] = (renders[name] ?? 0) + 1;
}
export function resetRenders() {
  for (const k of Object.keys(renders)) delete renders[k];
}
`;

/** Runs the step's checks against the learner's code. */
export async function check({ step, code, workDir }) {
  workDirForPaths = workDir;
  captureConsole();
  const output = [];
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed = `A promise was rejected and nothing caught it: ${describeError(err)}`;
  });
  process.on('uncaughtException', (err) => {
    crashed = `Your code crashed: ${describeError(err)}`;
  });

  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, 'track.js'), TRACK);
  const track = await import(pathToFileURL(join(workDir, 'track.js')).href);

  // Extra files of the step (e.g. a component for lazy()): .jsx/.js compiled to .js.
  for (const [name, text] of Object.entries(step.extra ?? {})) {
    if (/\.(jsx|js)$/.test(name)) {
      const out = name.replace(/\.jsx$/, '.js');
      writeFileSync(join(workDir, out), await compile(text, name));
    } else writeFileSync(join(workDir, name), text);
  }

  let version = 0;
  let compiled;
  try {
    compiled = await compile(code, LEARNER_FILE);
  } catch (e) {
    const message = syntaxMessage(e, 'Your code');
    return {
      checks: [{ id: 'load', label: 'Your code loads', ok: false, message }],
      output: [{ type: 'text', tone: 'error', text: message }],
    };
  }
  const load = async () => {
    version += 1;
    const file = join(workDir, `learner-${version}.mjs`);
    writeFileSync(file, compiled);
    try {
      return await import(pathToFileURL(file).href);
    } catch (e) {
      throw new LoadError(`Your code threw while it loaded: ${describeError(e)}`);
    }
  };

  let spec;
  try {
    writeFileSync(join(workDir, 'checks.mjs'), await compile(step.checks ?? '', 'checks.jsx'));
    spec = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
  } catch (e) {
    return {
      checks: [{ id: 'checks', label: 'The step’s checks load', ok: false, message: describeError(e) }],
      output: [],
    };
  }

  const t = makeTester();
  const user = userEvent.setup();
  const ctx = {
    code,
    step,
    workDir,
    load,
    React,
    rtl,
    user,
    renders: () => ({ ...track.renders }),
    resetRenders: () => track.resetRenders(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    logs: () => logs.slice(),
    show(label, node) {
      output.push({
        type: 'text',
        tone: 'info',
        text: `${label}\n${rtl.prettyDOM(node ?? document.body, 3000, { highlight: false }) || ''}`,
      });
    },
  };

  let timer;
  try {
    await Promise.race([
      spec.default(ctx, t),
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              Object.assign(new Error('timeout'), {
                friendly: `The checks waited ${CHECK_TIMEOUT_MS / 1000} seconds and gave up. Is a promise never resolving, or a state update looping forever?`,
              }),
            ),
          CHECK_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (e) {
    if (e instanceof LoadError) t.fail('Your code loads', e.message);
    else if (e?.friendly) t.fail('The checks finish', e.friendly);
    else if (e?.name === 'TestingLibraryElementError')
      t.fail('The screen shows what the checks look for', hidePaths(e.message.split('\n\n')[0]));
    else t.fail('Your code runs', `Something went wrong while checking: ${describeError(e)}`);
  } finally {
    clearTimeout(timer);
  }
  try {
    rtl.cleanup();
  } catch {
    /* already unmounted */
  }
  if (crashed) t.fail('Nothing crashed', crashed);
  if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
  return { checks: t.results, output };
}
