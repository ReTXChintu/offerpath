// Helpers every TypeScript check script can use (runtime.checkLib). They run
// inside QuickJS, before the step's checks.js. The learner's TypeScript was
// already type-checked and compiled: ctx.source is the TypeScript,
// ctx.code the JavaScript that runs, ctx.diagnostics its type errors, and
// ctx.typecheck(text) checks any other text (the type tests below).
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
  return `${err.name}: ${err.message}`;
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

// ---- TypeScript ----

/** The learner's type errors (not warnings). */
function typeErrors(ctx) {
  return (ctx.diagnostics || []).filter((d) => d.category === 'error');
}

function describeDiagnostic(d) {
  return `${d.line ? `line ${d.line}: ` : ''}${d.message}`;
}

/** A green line when TypeScript accepts the learner's code; else the first errors, by line. */
function expectNoTypeErrors(t, ctx, label = 'TypeScript accepts your code', hint) {
  const errors = typeErrors(ctx);
  if (!errors.length) return t.pass(label);
  const listed = errors.slice(0, 3).map(describeDiagnostic).join('\n');
  const more = errors.length > 3 ? `\n… and ${errors.length - 3} more.` : '';
  return t.fail(label, `${hint ? `${hint}\n` : ''}TypeScript says:\n${listed}${more}`);
}

/**
 * load() for a TypeScript step: refuses code with syntax errors first (the
 * compiled JavaScript would not mean what the learner wrote).
 */
function loadTs(ctx, t, names = [], scope = {}) {
  const syntax = typeErrors(ctx).filter((d) => d.code >= 1000 && d.code < 2000);
  if (syntax.length) {
    t.fail('Your code runs', `There is a syntax error: ${describeDiagnostic(syntax[0])}`);
    return null;
  }
  return loadOrFail(ctx, t, names, scope);
}

/**
 * Type-level tests: `tests` is TypeScript appended after the learner's code
 * (so it sees their names). Use `// @ts-expect-error` above a line that must
 * NOT compile, and plain lines (`const a: string[] = pluck(users, 'name');`)
 * for lines that must compile. Returns true when every test line holds.
 *
 * Errors in the learner's own lines are left to expectNoTypeErrors; only the
 * test lines count here, and the message names the test line that failed.
 */
async function typeTest(ctx, t, label, tests, message) {
  const base = ctx.source.replace(/\s*$/, '\n');
  const offset = base.split('\n').length - 1;
  const body = tests.replace(/^\n+/, '').replace(/\s*$/, '\n');
  const r = await ctx.typecheck(base + body);
  const lines = body.split('\n');
  const failed = r.diagnostics.filter((d) => d.category === 'error' && d.line > offset);
  if (!failed.length) return t.pass(label);
  const d = failed[0];
  const at = d.line - offset - 1;
  let why;
  if (d.code === 2578) {
    // An unused @ts-expect-error: the line after it compiled, but it should not.
    const next = lines.slice(at + 1).find((l) => l.trim() && !l.trim().startsWith('//')) || '';
    why = `This should be a type error, but TypeScript accepts it:\n${next.trim()}`;
  } else {
    why = `TypeScript rejects this line, which should compile:\n${(lines[at] || '').trim()}\n(${d.message})`;
  }
  return t.fail(label, message ? `${message}\n${why}` : why);
}

/** Runs ctx.source with a textual change (e.g. a new union member) and returns its errors. */
async function typeErrorsWith(ctx, from, to) {
  if (!ctx.source.includes(from)) return null;
  const r = await ctx.typecheck(ctx.source.replace(from, to));
  return r.diagnostics.filter((d) => d.category === 'error');
}
