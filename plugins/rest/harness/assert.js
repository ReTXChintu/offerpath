// Small helpers for lesson checks. Each helper throws a friendly Error
// that says what we expected and what we got.

export class CheckError extends Error {}

const show = (v) => {
  if (v === undefined) return 'undefined (nothing)';
  if (typeof v === 'string') return JSON.stringify(v);
  try {
    const s = JSON.stringify(v);
    return s.length > 300 ? s.slice(0, 300) + '…' : s;
  } catch {
    return String(v);
  }
};

function bodyOf(res) {
  if (res.body && typeof res.body === 'object' && Object.keys(res.body).length) return show(res.body);
  const pre = res.text && res.text.match(/<pre>([\s\S]*?)<\/pre>/);
  if (pre) return `(Express default HTML page) "${pre[1].split('<br>')[0].replace(/&nbsp;/g, ' ').trim()}"`;
  if (res.text) return show(res.text.length > 300 ? res.text.slice(0, 300) + '…' : res.text);
  return '(empty)';
}

export function fail(message) {
  throw new CheckError(message);
}

export function ok(condition, message) {
  if (!condition) fail(message);
}

export function status(res, expected, why = '') {
  if (res.status !== expected) {
    fail(
      `Expected status ${expected} but got ${res.status}.` +
        (why ? ` ${why}` : '') +
        `\nResponse body: ${bodyOf(res)}`,
    );
  }
}

export function equal(got, expected, what) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(expected);
  if (a !== b) fail(`${what}: expected ${show(expected)} but got ${show(got)}.`);
}

export function header(res, name, expected, why = '') {
  const got = res.headers[name.toLowerCase()];
  if (got === undefined) fail(`Expected a "${name}" header but it is missing.${why ? ' ' + why : ''}`);
  if (expected === undefined) return got;
  const pass = expected instanceof RegExp ? expected.test(got) : String(got) === String(expected);
  if (!pass) fail(`Header "${name}": expected ${expected instanceof RegExp ? expected : show(expected)} but got ${show(got)}.${why ? ' ' + why : ''}`);
  return got;
}

export function noHeader(res, name, why = '') {
  const got = res.headers[name.toLowerCase()];
  if (got !== undefined) fail(`Header "${name}" should NOT be set, but it is ${show(got)}.${why ? ' ' + why : ''}`);
}

export function json(res, what = 'The response') {
  const type = res.headers['content-type'] || '';
  if (!/json/.test(type)) fail(`${what} should be JSON, but Content-Type is ${show(type || undefined)}. Tip: use res.json(...).\nBody: ${bodyOf(res)}`);
  return res.body;
}

export function emptyBody(res, why = '') {
  if (res.text && res.text.length) fail(`Expected an empty body${why ? ' (' + why + ')' : ''} but got ${show(res.text)}.`);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
