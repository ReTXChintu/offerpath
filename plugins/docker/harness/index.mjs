// The Docker and CI/CD plugin's check harness, run by Offerpath's Node helper
// in a child process per check (docs/learn.md, "Node plugins"). No Docker runs:
// the checks parse and lint what the learner writes.
//
// The learner's buffer is one or more files. Text before the first marker
// line belongs to the step's main file (the checks module's `main` export,
// 'Dockerfile' by default); every other file follows a marker line:
//
//   # ==== file: .dockerignore ====
//
// (`// ==== file: … ====` works too, as in the Testing plugin.) The marker is a
// comment in Dockerfiles, .dockerignore and YAML, so the buffer reads well.
// Line numbers in messages are the editor's lines, not the file's.
//
// The step's checks.js is a real ES module with the shared contract:
//
//   export const main = 'compose.yaml';
//   export default async function check(ctx, t) {
//     const c = await ctx.compose();
//     if (!c) return;
//     t.ok(c.data.services.db, 'There is a db service', '…');
//   }
//
// `ctx` has code, step, files, file(name), has(name), lineOf(name),
// dockerfile(name), yaml(name), compose(name), workflow(name),
// dockerignore(name), log(line), and the helper modules df (Dockerfile helpers),
// rules (Compose and Actions helpers) and parse (the raw parsers).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import * as df from './dockerfile.mjs';
import { dockerignore } from './dockerignore.mjs';
import * as rules from './rules.mjs';
import { loadYaml, validateSchema } from './yaml-tools.mjs';

const CHECK_TIMEOUT_MS = 15_000;
export const FILE_MARK = /^\s*(?:#|\/\/)\s*====\s*file:\s*(.+?)\s*====\s*$/;

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 300 ? s.slice(0, 297) + '...' : s;
};

/**
 * The editor's buffer as files: `{ name: { text, offset } }`, where `offset`
 * is how many buffer lines come before the file's first line.
 */
export function splitFiles(code, main = 'Dockerfile') {
  const lines = String(code ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const files = {};
  let current = main;
  let start = 0;
  let body = [];
  const flush = () => {
    if (current === main && !body.join('').trim() && files[main] === undefined && start === 0) {
      // Nothing before the first marker: no main file from the preamble.
      if (lines.some((l) => FILE_MARK.test(l))) return;
    }
    files[current] = { text: body.join('\n'), offset: start };
  };
  lines.forEach((line, i) => {
    const m = FILE_MARK.exec(line);
    if (!m) {
      body.push(line);
      return;
    }
    flush();
    current = m[1].trim().replace(/^\.\//, '');
    start = i + 1;
    body = [];
  });
  flush();
  return files;
}

export function makeTester() {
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
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(
        v?.ok
          ? { label, ok: true, ...(v.message ? { message: v.message } : {}) }
          : { label, ok: false, message: v?.message || 'The check failed.' },
      ),
  };
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(message), { timeout: true })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** " (line N)", or nothing. */
export const at = (line) => (line ? ` (line ${line})` : '');

/** The check context for one buffer; `root` holds pack-data/schemas. */
export function makeContext({ code, step, root, main, t, logs }) {
  const files = splitFiles(code, main);
  const missing = new Set();
  const need = (name) => {
    if (files[name]) return files[name];
    if (!missing.has(name)) {
      missing.add(name);
      t.fail(
        `There is a ${name}`,
        name === main
          ? `Write the ${name} at the top of the editor.`
          : `Add the file with a line "# ==== file: ${name} ====" and its content below it.`,
      );
    }
    return null;
  };
  const yamlOf = async (name, kind) => {
    const f = need(name);
    if (!f) return null;
    if (!f.text.trim()) {
      t.fail(`${name} is not empty`, `${name} is empty. Write its content first.`);
      return null;
    }
    const y = await loadYaml(f.text, { lineOffset: f.offset });
    if (!y.ok) {
      t.fail(`${name} is valid YAML`, `${y.error.message}${at(y.error.line)}`);
      return null;
    }
    if (!y.data || typeof y.data !== 'object' || Array.isArray(y.data)) {
      t.fail(`${name} is valid YAML`, `${name} should be a map of keys at the top level.`);
      return null;
    }
    if (kind) {
      const problem = await validateSchema(kind, y.data, y, root);
      const what = kind === 'compose' ? 'the Compose spec' : 'the GitHub Actions workflow schema';
      if (problem) {
        t.fail(`${name} follows ${what}`, `${problem.message}${at(problem.line)}`);
        return null;
      }
    }
    return y;
  };
  return {
    code,
    step,
    files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.text])),
    file: (name = main) => files[name]?.text,
    has: (name) => Boolean(files[name]?.text.trim()),
    /** The editor line of a file's own line `n`. */
    lineOf: (name, n) => n + (files[name]?.offset ?? 0),
    at,
    show,
    log: (line) => logs.push(String(line)),
    df,
    rules,
    parse: { dockerfile: df.parseDockerfile, yaml: loadYaml, dockerignore },
    /** The parsed Dockerfile, or null after a red line (missing, empty, or does not parse). */
    dockerfile(name = 'Dockerfile') {
      const f = need(name);
      if (!f) return null;
      const parsed = df.parseDockerfile(f.text, { lineOffset: f.offset });
      if (!parsed.instructions.length) {
        t.fail(`${name} has instructions`, `${name} is empty. Start with FROM and a base image.`);
        return null;
      }
      if (parsed.errors.length) {
        const e = parsed.errors[0];
        t.fail(`${name} parses`, `${e.message}${at(e.line)}`);
        return null;
      }
      return parsed;
    },
    /** `{ data, line(path), style(path), … }`, or null after a red line. */
    yaml: (name) => yamlOf(name, null),
    compose: (name = 'compose.yaml') => yamlOf(name, 'compose'),
    workflow: (name) => yamlOf(name ?? main, 'workflow'),
    /** A matcher for the .dockerignore in the buffer, or null after a red line. */
    dockerignore(name = '.dockerignore') {
      const f = need(name);
      if (!f) return null;
      return dockerignore(f.text, { lineOffset: f.offset });
    },
  };
}

export async function check({ step, code, workDir, root }) {
  const t = makeTester();
  const logs = [];
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');
  let spec;
  try {
    // A fresh URL each time: one process may check several times (tests, a warm helper).
    spec = await import(`${pathToFileURL(join(workDir, 'checks.mjs')).href}?t=${Date.now()}-${Math.random()}`);
  } catch (err) {
    return {
      checks: [{ id: 'checks', label: 'The step’s checks load', ok: false, message: String(err?.message ?? err) }],
      output: [],
    };
  }
  const ctx = makeContext({ code, step, root, main: spec.main ?? 'Dockerfile', t, logs });
  try {
    await withTimeout(
      Promise.resolve().then(() => spec.default(ctx, t)),
      CHECK_TIMEOUT_MS,
      `The checks stopped after ${CHECK_TIMEOUT_MS / 1000} seconds.`,
    );
  } catch (err) {
    t.fail(
      err?.timeout ? 'The checks finish in time' : 'The checks run',
      err?.timeout ? err.message : `The checks could not read your files: ${err?.message ?? err}`,
    );
  }
  const output = [];
  if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
  return { checks: t.results, output };
}
