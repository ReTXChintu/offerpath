// The REST plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md). Ported from the playground's
// runner/child.js: the learner's code is an Express app (`export default app`),
// the step's checks.js has `{ demo, checks: [{ name, run, timeout? }] }`, and
// each check gets `{ app, mod, api: supertest(app), logs }`.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

let supertest;
let esbuild;

const logs = [];
const shortStack = (text) =>
  text
    .split('\n')
    .filter((line, i) => i === 0 || !/^\s+at /.test(line) || line.includes('learner-'))
    .map((line) =>
      line.replace(/\(?file:\/\/\/.*?learner-[^?]*\?v=\d+:(\d+):(\d+)\)?/, '(your code, line $1)'),
    )
    .join('\n');
const fmt = (args) =>
  args
    .map((a) => {
      if (a instanceof Error) return shortStack(a.stack || String(a));
      if (typeof a === 'string') return shortStack(a);
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(' ');

const withTimeout = (promise, ms, message) =>
  Promise.race([
    promise,
    new Promise((_, rej) =>
      setTimeout(() => rej(Object.assign(new Error(message), { timeout: true })), ms),
    ),
  ]);
const NO_RESPONSE =
  'No response after 1.2 seconds. Does every path in your route send a response (res.json / res.send / res.end) or call next()?';

/** Loads Express and supertest before the run's time limit starts. */
export async function prepare() {
  supertest = (await import('supertest')).default;
  await import('express');
  try {
    esbuild = await import('esbuild');
  } catch {
    esbuild = null;
  }
}

function cleanError(err, codeFile) {
  let msg = err && err.message ? err.message : String(err);
  if (err && err.name && err.name !== 'Error' && !msg.startsWith(err.name))
    msg = `${err.name}: ${msg}`;
  if (err && err.name === 'SyntaxError' && esbuild) {
    // Node does not say the line for ESM syntax errors, so ask esbuild.
    try {
      esbuild.transformSync(readFileSync(codeFile, 'utf8'), { loader: 'js', format: 'esm' });
    } catch (e) {
      const first = e.errors && e.errors[0];
      if (first && first.location)
        return `SyntaxError: ${first.text} (line ${first.location.line}: ${first.location.lineText.trim()})`;
    }
    return msg;
  }
  const stack = (err && err.stack ? err.stack : '')
    .split('\n')
    .filter((l) => l.includes('learner-'))
    .slice(0, 2);
  return stack.length
    ? msg +
        '\n' +
        stack
          .map((l) =>
            l
              .trim()
              .replace(
                /\(?file:\/\/\/.*?learner-[^?]*\?v=\d+:(\d+):(\d+)\)?/,
                '(your code, line $1)',
              ),
          )
          .join('\n')
    : msg;
}

function sendRequest(app, r) {
  const method = (r.method || 'GET').toLowerCase();
  let req = supertest(app)[method](r.path || '/');
  const headers = r.headers || {};
  for (const [k, v] of Object.entries(headers)) req = req.set(k, String(v));
  if (r.attach)
    req = req.attach(r.attach.field, Buffer.from(r.attach.content || ''), {
      filename: r.attach.filename,
      contentType: r.attach.contentType,
    });
  if (r.body !== undefined && r.body !== null && r.body !== '') {
    const hasType = Object.keys(headers).some((k) => k.toLowerCase() === 'content-type');
    if (typeof r.body === 'string' && !hasType) req = req.set('Content-Type', 'application/json');
    req = req.send(r.body);
  }
  return req.then((res) => ({ status: res.status, headers: res.headers, body: res.text }));
}

const parseBody = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/** Runs the step's checks, then its demo requests for the output panel. */
export async function check({ step, code, workDir }) {
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) => {
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + fmt(args));
      if (logs.length > 500) logs.shift();
    };
  }
  const codeFile = join(workDir, 'learner-code.mjs');
  writeFileSync(codeFile, code);
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default { checks: [] };');
  copyFileSync(
    join(process.env.OFFERPATH_PLUGIN_CONTENT, 'harness', 'assert.js'),
    join(workDir, 'assert.js'),
  );

  let crashed = null;
  process.on('unhandledRejection', (err) =>
    logs.push('[unhandled promise rejection] ' + cleanError(err, codeFile)),
  );
  process.on('uncaughtException', (err) => {
    crashed = 'Your code crashed: ' + cleanError(err, codeFile);
  });

  let version = 0;
  const load = async () => {
    version += 1;
    const mod = await import(pathToFileURL(codeFile).href + '?v=' + version);
    const app = mod.default;
    if (typeof app !== 'function') {
      throw new Error(
        'Your code must end with `export default app` (an Express app). I could not find a default export that is an app.',
      );
    }
    return { app, mod };
  };

  const { default: spec } = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
  const checks = [];
  const output = [];
  try {
    await load();
  } catch (err) {
    const message = cleanError(err, codeFile);
    return {
      checks: [{ id: 'load', label: 'Your code loads', ok: false, message }],
      output: [
        { type: 'text', tone: 'error', text: message },
        { type: 'logs', lines: logs },
      ],
    };
  }
  for (const [i, c] of spec.checks.entries()) {
    const id = `check-${i + 1}`;
    let loaded;
    try {
      loaded = await load();
    } catch (err) {
      checks.push({ id, label: c.name, ok: false, message: cleanError(err, codeFile) });
      continue;
    }
    const before = logs.length;
    try {
      await withTimeout(
        c.run({
          app: loaded.app,
          mod: loaded.mod,
          api: supertest(loaded.app),
          logs: () => logs.slice(before),
        }),
        c.timeout || 1200,
        NO_RESPONSE,
      );
      checks.push({ id, label: c.name, ok: !crashed, ...(crashed ? { message: crashed } : {}) });
    } catch (err) {
      const isCheck = err && err.constructor && err.constructor.name === 'CheckError';
      const message =
        isCheck || err.timeout ? err.message : 'Error while checking: ' + cleanError(err, codeFile);
      checks.push({ id, label: c.name, ok: false, message });
    }
  }

  // The demo requests: what the solution's API answers, shown under the checks.
  if (spec.demo?.length) {
    try {
      const { app } = await load();
      for (const r of spec.demo) {
        if (r.waitMs) await new Promise((res) => setTimeout(res, r.waitMs));
        const title = `${(r.method || 'GET').toUpperCase()} ${r.path || '/'}`;
        try {
          const res = await withTimeout(sendRequest(app, r), 1500, NO_RESPONSE);
          output.push({ type: 'json', title, status: res.status, value: parseBody(res.body) });
        } catch (err) {
          output.push({ type: 'text', tone: 'error', text: `${title}: ${err.message}` });
        }
      }
    } catch {
      /* the checks already say why it does not load */
    }
  }
  if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
  return { checks, output };
}
