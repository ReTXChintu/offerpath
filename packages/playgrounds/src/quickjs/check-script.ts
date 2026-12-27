import type { CheckResult } from '../format';

/**
 * Script checks (`checks.js`) are small ES modules:
 *
 * ```js
 * export async function before(ctx) { … }      // optional, runs before the learner's code
 * export default async function check(ctx, t) {
 *   t.ok(cond, 'passed label', 'friendly fail message');
 * }
 * ```
 *
 * QuickJS evaluates them as scripts, so the two `export` forms above (and
 * `export const` / `export function`) are rewritten to assignments on
 * `__exports`. Imports are not allowed: shared helpers go in the plugin's
 * `runtime.checkLib`, which is evaluated first.
 */
export function moduleToScript(source: string): string {
  if (/^\s*import\s/m.test(source)) {
    throw new Error('A check script cannot import; put shared helpers in the plugin checkLib.');
  }
  return source
    .replace(/^export default async function\s*(\w*)/gm, (_m, name: string) => {
      return `__exports.default = async function ${name || 'check'}`;
    })
    .replace(/^export default function\s*(\w*)/gm, (_m, name: string) => {
      return `__exports.default = function ${name || 'check'}`;
    })
    .replace(/^export default /gm, '__exports.default = ')
    .replace(/^export (async )?function (\w+)/gm, (_m, a: string | undefined, name: string) => {
      return `__exports.${name} = ${a ?? ''}function ${name}`;
    })
    .replace(/^export (const|let) (\w+)\s*=/gm, (_m, _k: string, name: string) => {
      return `__exports.${name} =`;
    });
}

/** The `t` object checks write to, defined inside QuickJS. */
export const TESTER_PRELUDE = String.raw`
globalThis.__exports = {};
globalThis.__makeTester = () => {
  const results = [];
  let n = 0;
  const show = (v) => { const s = JSON.stringify(v); return s === undefined ? String(v) : s.length > 300 ? s.slice(0, 297) + '...' : s; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const add = (r) => { results.push({ id: 'check-' + ++n, ...r }); return r.ok; };
  return {
    results,
    ok: (cond, label, failMessage) => add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info }),
    equal: (actual, expected, label, failMessage) => same(actual, expected)
      ? add({ label, ok: true })
      : add({ label, ok: false, expected: show(expected), got: show(actual), message: failMessage ?? ('Expected ' + show(expected) + ', got ' + show(actual) + '.') }),
    status: (res, code, label) => {
      const got = res && res.status;
      return got === code
        ? add({ label: label ?? 'Status ' + code, ok: true })
        : add({ label: label ?? 'Status ' + code, ok: false, expected: String(code), got: String(got), message: 'Expected HTTP status ' + code + ', got ' + got + '.' });
    },
    verdict: (v, label) => add(v && v.ok
      ? { label: label ?? 'Correct', ok: true, ...(v.message ? { message: v.message } : {}) }
      : { label: label ?? 'Correct', ok: false, message: (v && v.message) || 'The check failed.' }),
  };
};
`;

/** Checks that came back from QuickJS, defensively typed. */
export function asCheckResults(value: unknown): CheckResult[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
    .map((r, i) => ({
      id: typeof r.id === 'string' ? r.id : `check-${i + 1}`,
      label: typeof r.label === 'string' ? r.label : String(r.name ?? `Check ${i + 1}`),
      ok: r.ok === true || r.pass === true,
      ...(typeof r.expected === 'string' ? { expected: r.expected } : {}),
      ...(typeof r.got === 'string' ? { got: r.got } : {}),
      ...(typeof r.message === 'string' && r.message ? { message: r.message } : {}),
      ...(typeof r.info === 'string' ? { info: r.info } : {}),
      ...(r.stretch === true ? { stretch: true } : {}),
      ...(typeof r.ms === 'number' ? { ms: r.ms } : {}),
    }));
}
