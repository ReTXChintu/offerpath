// Helpers every system design check script can use (runtime.checkLib). They
// run inside QuickJS, before the step's checks.js. Adapted from the
// JavaScript plugin's checks-lib.js, plus helpers for structured answers:
// near() for estimates (a number within a tolerance), pick() for a choice
// among named options, and why() for a short reason that must name an idea.
// Timers are virtual: settle() lets every pending setTimeout fire at once.

/** A short, readable picture of any value, for "expected … got …". */
function show(v, depth = 0) {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (typeof v === 'string') return depth ? JSON.stringify(v) : JSON.stringify(v);
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'bigint') return `${v}n`;
  if (typeof v === 'symbol') return v.toString();
  if (typeof v === 'function') return `[Function${v.name ? ` ${v.name}` : ''}]`;
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (depth > 3) return Array.isArray(v) ? '[…]' : '{…}';
  if (typeof v.then === 'function') return 'a Promise';
  if (v instanceof Date) return `Date(${isNaN(v) ? 'Invalid' : v.toISOString()})`;
  if (v instanceof Map)
    return `Map(${[...v].map(([k, x]) => `${show(k, depth + 1)} => ${show(x, depth + 1)}`).join(', ')})`;
  if (v instanceof Set) return `Set(${[...v].map((x) => show(x, depth + 1)).join(', ')})`;
  if (Array.isArray(v)) {
    const items = v.slice(0, 20).map((x) => show(x, depth + 1));
    if (v.length > 20) items.push(`… ${v.length - 20} more`);
    return `[${items.join(', ')}]`;
  }
  const keys = Object.keys(v);
  const body = keys.slice(0, 20).map((k) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${show(v[k], depth + 1)}`);
  if (keys.length > 20) body.push('…');
  const s = `{ ${body.join(', ')} }`;
  return s === '{  }' ? '{}' : s;
}

/** Deep equality for plain data: NaN equals NaN, Dates by time, Maps and Sets by content. */
function same(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !same(v, b.get(k))) return false;
    return true;
  }
  if (a instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
}

/** "line 3" from a QuickJS stack, for code loaded by load(). */
function lineOf(err) {
  const m = /<input>:(\d+)/.exec((err && err.stack) || '');
  return m ? Number(m[1]) : null;
}

function describeError(err) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const line = lineOf(err);
  return `${err.name}: ${err.message}${line ? ` (line ${line})` : ''}`;
}

/**
 * Runs the learner's code once, in strict mode, and returns the names it
 * declared: `load(ctx.code, ['add', 'counter'])`.
 *
 * Returns `{ values, logs, error }`. `logs` holds what the code printed while
 * loading (and later, through the same console). `scope` passes extra
 * globals in by name.
 */
function load(code, names = [], scope = {}) {
  const logs = [];
  const fmt = (args) => args.map((a) => (typeof a === 'string' ? a : show(a))).join(' ');
  const mine = {};
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    mine[level] = (...args) => {
      logs.push(fmt(args));
      console[level](...args);
    };
  }
  // Answers are written as small modules (`export const estimate = …`); the
  // code runs as a function body, so `export` is dropped (lines stay the same).
  code = code.replace(/^(\s*)export\s+(?=(const|let|var|function|async|class)\b)/gm, '$1');
  const params = ['console', 'exports', ...Object.keys(scope)];
  const ret = names.map((n) => `${JSON.stringify(n)}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ');
  // The learner's first line stays line 1, so error lines match the editor.
  const src = `(function (${params.join(', ')}) {'use strict';${code}\n;return { ${ret} };\n})`;
  let fn;
  try {
    fn = (0, eval)(src);
  } catch (err) {
    const line = lineOf(err);
    const lines = code.split('\n').length;
    const where = !line ? '' : line > lines ? ' near the end (a missing } or ) ?)' : ` on line ${line}`;
    return { values: {}, logs, error: `Your code has a syntax error${where}: ${err.message}` };
  }
  try {
    const values = fn(mine, {}, ...Object.values(scope));
    return { values, logs, error: null };
  } catch (err) {
    return { values: {}, logs, error: `Your code threw while it ran: ${describeError(err)}` };
  }
}

/**
 * load() for a check: reports "Your code runs" and returns the values, or
 * null after a red line when it does not load (stop the check then).
 */
function loadOrFail(ctx, t, names = [], scope = {}) {
  const r = load(ctx.code, names, scope);
  if (r.error) {
    t.fail('Your code runs', r.error);
    return null;
  }
  for (const n of names) {
    if (r.values[n] === undefined) {
      t.fail(`\`${n}\` exists`, `Keep the name \`${n}\`: the checks look for it. Did you rename or delete it?`);
      return null;
    }
  }
  return { ...r.values, __logs: r.logs };
}

/** Lets every pending timer and promise run (virtual time: instant). */
function settle(ms = 1e9) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Advances virtual time by `ms`, running the timers due in that window. */
function advance(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The virtual clock in ms (starts at 0 for each run). */
function now() {
  return __now();
}

/** t.equal with deep equality and readable values. */
function eq(t, actual, expected, label, message) {
  if (same(actual, expected)) return t.pass(label);
  t.results.push({
    id: `check-${t.results.length + 1}`,
    label,
    ok: false,
    expected: show(expected),
    got: show(actual),
    message: message || `Expected ${show(expected)}, got ${show(actual)}.`,
  });
  return false;
}

/** Calls fn; returns `{ value }` or `{ error }` (sync throws only). */
function attempt(fn) {
  try {
    return { value: fn() };
  } catch (error) {
    return { error };
  }
}

/** Awaits fn(); returns `{ value }` or `{ error }`, with a virtual-time cap. */
async function attemptAsync(fn, capMs = 1e8) {
  const timeout = Symbol('timeout');
  try {
    const value = await Promise.race([
      Promise.resolve().then(fn),
      new Promise((resolve) => setTimeout(() => resolve(timeout), capMs)),
    ]);
    if (value === timeout) return { error: new Error('It never settled.'), timedOut: true };
    return { value };
  } catch (error) {
    return { error };
  }
}

/** The learner's code without comments and strings, to look for a word in the code itself. */
function codeOnly(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/`(?:\\[\s\S]|[^\\`])*`/g, '``')
    .replace(/'(?:\\.|[^\\'\n])*'/g, "''")
    .replace(/"(?:\\.|[^\\"\n])*"/g, '""');
}

/** True when the learner's code (not its comments or strings) matches `re`. */
function uses(code, re) {
  return re.test(codeOnly(code));
}

/**
 * Timers for learner code that catch errors thrown inside callbacks, so one
 * bad callback becomes a red check instead of ending the whole run:
 * `const timers = catchingTimers(); load(code, names, timers.scope)`, then
 * read `timers.errors`.
 */
function catchingTimers() {
  const errors = [];
  const wrap = (fn) => (...args) => {
    try {
      return fn(...args);
    } catch (e) {
      errors.push(e);
    }
  };
  return {
    errors,
    scope: {
      setTimeout: (fn, ms, ...args) => setTimeout(wrap(fn), ms, ...args),
      setInterval: (fn, ms, ...args) => setInterval(wrap(fn), ms, ...args),
      clearTimeout,
      clearInterval,
    },
  };
}

/** Calls fn and reports a throw as a red line; returns `{ value }` or null. */
function callOrFail(t, label, fn) {
  try {
    return { value: fn() };
  } catch (e) {
    t.fail(label, `It threw: ${describeError(e)}`);
    return null;
  }
}

// -- Structured answers -------------------------------------------------------

/** A number written for people: 1,157 / 3.5 / 0.04. */
function num(n) {
  if (typeof n !== 'number' || !isFinite(n)) return show(n);
  const a = Math.abs(n);
  if (a >= 1000) return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (a >= 10) return String(Math.round(n * 10) / 10);
  if (a >= 0.01) return String(Math.round(n * 100) / 100);
  return n.toPrecision(2);
}

/**
 * An estimate within a tolerance (15% by default):
 * near(t, got, 1157, 'Writes per second', { hint: 'Did you divide by 86,400?' }).
 * `tolerance` is a share of the expected value. `hints` maps a check to a
 * message for a known wrong answer: [{ when: (got) => …, say: '…' }].
 */
function near(t, got, expected, label, opts = {}) {
  const tolerance = opts.tolerance ?? 0.15;
  if (typeof got !== 'number' || !isFinite(got)) {
    t.results.push({
      id: `check-${t.results.length + 1}`,
      label,
      ok: false,
      expected: `about ${num(expected)}`,
      got: show(got),
      message: `Expected a number, about ${num(expected)}, got ${show(got)}. Fill it in as a number, not a string.`,
    });
    return false;
  }
  if (Math.abs(got - expected) <= Math.abs(expected) * tolerance) return t.pass(label);
  const known = (opts.hints || []).find((h) => h.when(got));
  const why = known ? known.say : opts.hint || '';
  t.results.push({
    id: `check-${t.results.length + 1}`,
    label,
    ok: false,
    expected: `about ${num(expected)}`,
    got: num(got),
    message: `Expected about ${num(expected)}, got ${num(got)}.${why ? ` ${why}` : ''}`,
  });
  return false;
}

/** True when `got` is `expected` times `factor`, give or take 15% (a known slip). */
function times(got, expected, factor) {
  return typeof got === 'number' && Math.abs(got - expected * factor) <= Math.abs(expected * factor) * 0.15;
}

/** A choice among named options, case and spaces ignored. `wrong` maps an option to a message. */
function pick(t, got, expected, label, wrong = {}, options = null) {
  const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  const g = norm(got);
  if (g === norm(expected)) return t.pass(label);
  const list = options ? ` Pick one of: ${options.join(', ')}.` : '';
  const message = !g
    ? `Choose an answer.${list}`
    : Object.entries(wrong).find(([k]) => norm(k) === g)?.[1] || (options && !options.map(norm).includes(g) ? `"${got}" is not one of the options.${list}` : `"${got}" is not the best fit here. Think about what this need is really about.`);
  t.results.push({ id: `check-${t.results.length + 1}`, label, ok: false, got: show(got), message });
  return false;
}

/**
 * A short reason that names the key idea: each idea is a list of words or
 * regexes, and any one of them counts (lenient on wording, not on meaning).
 * why(t, answer.why, [['hit', 'fast', 'memory'], ['ttl', 'expire']], 'Why a cache')
 */
function why(t, text, ideas, label, describe = []) {
  const s = String(text ?? '').toLowerCase();
  if (s.trim().length < 12) {
    return t.fail(label, 'Write one short sentence in `why`: the reason you would say out loud.');
  }
  const has = (alts) => alts.some((a) => (a instanceof RegExp ? a.test(s) : s.includes(String(a).toLowerCase())));
  const missing = ideas.map((alts, i) => (has(alts) ? null : describe[i] || alts.slice(0, 3).map(String).join(' / '))).filter(Boolean);
  if (!missing.length) return t.pass(label);
  return t.fail(label, `Your reason doesn't mention ${missing.length > 1 ? 'these ideas' : 'this idea'} yet: ${missing.join('; ')}.`);
}

/** The same set of ids, order ignored: reports what is missing and what is extra. */
function sameSet(t, got, expected, label, names = {}) {
  if (!Array.isArray(got)) return t.fail(label, `Expected a list, got ${show(got)}.`);
  const g = got.map((x) => String(x).trim().toLowerCase());
  const missing = expected.filter((x) => !g.includes(x));
  const extra = g.filter((x) => !expected.includes(x));
  if (!missing.length && !extra.length && g.length === expected.length) return t.pass(label);
  const say = (ids) => ids.map((id) => (names[id] ? `${id} (${names[id]})` : id)).join(', ');
  const parts = [];
  if (missing.length) parts.push(`missing ${say(missing)}`);
  if (extra.length) parts.push(`should not have ${say(extra)}`);
  if (!parts.length) parts.push('an id is listed twice');
  t.results.push({ id: `check-${t.results.length + 1}`, label, ok: false, expected: show(expected), got: show(got), message: `Not yet: ${parts.join('; ')}.` });
  return false;
}
