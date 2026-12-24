// Tiny test helpers used by the hidden checks. Messages are written for the learner.

export class Fail extends Error {}

const show = (v) => {
  const s = JSON.stringify(v);
  return s === undefined ? 'undefined' : s.length > 300 ? s.slice(0, 300) + '…' : s;
};

/** Returns a friendly sentence about the FIRST difference, or null if equal. */
export function firstDiff(expected, actual, path = 'data') {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return `${path} should be a list ${show(expected)}, but it is ${show(actual)}.`;
    if (expected.length !== actual.length) {
      return `${path} should have ${expected.length} item(s), but it has ${actual.length}.\n  expected: ${show(expected)}\n  you got:  ${show(actual)}`;
    }
    for (let i = 0; i < expected.length; i++) {
      const d = firstDiff(expected[i], actual[i], `${path}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object' || Array.isArray(actual)) {
      return `${path} should be an object ${show(expected)}, but it is ${show(actual)}.`;
    }
    for (const k of Object.keys(expected)) {
      if (!(k in actual)) return `${path} is missing the field "${k}". Did you ask for it (with the exact name)?`;
    }
    for (const k of Object.keys(actual)) {
      if (!(k in expected)) return `${path} has an extra field "${k}" that the task did not ask for. Remove it.`;
    }
    for (const k of Object.keys(expected)) {
      const d = firstDiff(expected[k], actual[k], `${path}.${k}`);
      if (d) return d;
    }
    return null;
  }
  if (expected !== actual) return `${path} should be ${show(expected)}, but it is ${show(actual)}.`;
  return null;
}

export function errorList(r) {
  const errs = r?.body?.errors;
  return Array.isArray(errs) ? errs : [];
}

export function errorText(r) {
  return errorList(r).map((e) => `"${e.message}"${e.extensions?.code ? ` (code ${e.extensions.code})` : ''}`).join(', ');
}

export const expect = {
  ok(cond, message) {
    if (!cond) throw new Fail(message);
  },
  noErrors(r, extra = '') {
    const errs = errorList(r);
    if (errs.length) {
      const log = r.serverLog?.length ? `\n  Real error on the server: ${r.serverLog.join(' | ')}` : '';
      throw new Fail(`Expected no errors, but the response has errors: ${errorText(r)}.${log}${extra ? '\n  ' + extra : ''}`);
    }
  },
  status(r, code, why = '') {
    if (r.status !== code) throw new Fail(`Expected HTTP status ${code}, but it was ${r.status}.${why ? ' ' + why : ''}`);
  },
  data(r, expected, hint = '') {
    const d = firstDiff(expected, r?.body?.data);
    if (d) throw new Fail(d + (hint ? `\n  Hint: ${hint}` : ''));
  },
  equal(actual, expected, label) {
    const d = firstDiff(expected, actual, label);
    if (d) throw new Fail(d);
  },
  /** Expects an error with this code (and optional message / path). */
  error(r, { code, message, path }) {
    const errs = errorList(r);
    if (!errs.length) throw new Fail(`Expected an error${code ? ` with code ${code}` : ''}, but the response has no errors. data = ${show(r?.body?.data)}`);
    const match = errs.find((e) => (!code || e.extensions?.code === code) && (!message || e.message === message));
    if (!match) {
      throw new Fail(`Expected an error with ${code ? `code "${code}"` : ''}${code && message ? ' and ' : ''}${message ? `message "${message}"` : ''}, but got: ${errorText(r)}.`);
    }
    if (path && JSON.stringify(match.path) !== JSON.stringify(path)) {
      throw new Fail(`The error path should be ${show(path)}, but it is ${show(match.path)}.`);
    }
    return match;
  },
};

export function createTester() {
  const results = [];
  return {
    results,
    async test(name, fn) {
      try {
        await fn();
        results.push({ name, pass: true });
      } catch (err) {
        results.push({ name, pass: false, message: err instanceof Fail || err?.isLearner ? err.message : `Something went wrong: ${err?.message ?? err}` });
      }
    },
    fail(name, message) {
      results.push({ name, pass: false, message });
    },
    pass(name) {
      results.push({ name, pass: true });
    },
  };
}
