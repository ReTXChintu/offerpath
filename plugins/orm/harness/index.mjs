// The ORM plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md). Ported from the playground's
// src/child.js and src/run.js: the learner's code is the body of an async
// function that gets the ORM's variables (prisma, db, dataSource, …), runs on
// a fresh copy of the seeded database, and returns a value; the lesson's own
// check(ctx) (kept as the playground wrote it, in lessons/) judges it.
import { execFile } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import util from 'node:util';

import { getLesson } from './lessons/index.js';
import { PRISMA_CLI } from './paths.js';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const isMeta = (q) =>
  /^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|START TRANSACTION|PRAGMA)/i.test(q.trim());

function normalize(value) {
  const seen = new WeakSet();
  return JSON.stringify(value, function (k, v) {
    if (typeof v === 'bigint') return Number(v);
    if (v && typeof v === 'object') {
      if (v._bsontype === 'ObjectId') return v.toHexString();
      if (v.constructor?.name === 'Decimal' && typeof v.toFixed === 'function') return Number(v);
      if (seen.has(v)) return '[circular]';
      seen.add(v);
    }
    return v;
  });
}

function errInfo(e) {
  if (!e) return null;
  const stack = String(e.stack || '');
  const m = stack.match(/<anonymous>:(\d+):(\d+)/);
  return {
    name: e.name || 'Error',
    code: e.code ?? e.original?.code ?? null,
    message: String(e.message ?? e).slice(0, 2500),
    line: m ? Number(m[1]) - 2 : null,
  };
}

let prepared = null;

/** Opens the ORM on a fresh copy of the database before the time limit starts. */
export async function prepare({ step, workDir, services }) {
  const lesson = getLesson(step.id);
  if (!lesson) throw new Error(`The ORM plugin has no lesson "${step.id}".`);
  if (lesson.orm === 'prisma-schema') {
    prepared = { lesson };
    return;
  }
  const queries = [];
  let muted = false;
  const log = (q) => {
    if (!muted) queries.push(q);
  };
  log.reset = () => {
    queries.length = 0;
  };
  const { adapters } = await import('./orms/adapters.js');
  const env = await adapters[lesson.orm]({
    dbPath: path.join(workDir, 'run.db'),
    mongoUri: services?.mongoUri,
    runId: path.basename(workDir).replace(/[^a-z0-9]/gi, ''),
    log,
  });
  log.reset();
  prepared = { lesson, env, queries, mute: () => (muted = true) };
}

function runSchema(text, workDir) {
  const file = path.join(workDir, 'schema.prisma');
  writeFileSync(file, text);
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [PRISMA_CLI, 'validate', '--schema', file],
      {
        cwd: workDir,
        timeout: 25_000,
        // No update check or telemetry: offline, and without them it waits on the network.
        env: {
          ...process.env,
          PRISMA_HIDE_UPDATE_MESSAGE: '1',
          CHECKPOINT_DISABLE: '1',
          DATABASE_URL: 'file:./dev.db',
        },
      },
      (err, stdout, stderr) => {
        rmSync(file, { force: true });
        const output = (String(stdout) + String(stderr))
          .replace(/^Prisma schema loaded from .*\n?/m, '')
          .replace(file, 'schema.prisma')
          .trim();
        resolve({
          queries: [],
          dataQueries: [],
          logs: [output],
          result: { valid: !err, output },
          schemaValid: !err,
        });
      },
    );
  });
}

async function runCode(code) {
  const { lesson, env, queries, mute } = prepared;
  const logs = [];
  const out = { queries, logs };
  const capture = (...a) =>
    logs.push(
      a
        .map((x) => (typeof x === 'string' ? x : util.inspect(x, { depth: 4, breakLength: 100 })))
        .join(' '),
    );
  const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  let fn;
  try {
    fn = new AsyncFunction(...Object.keys(env.args), code);
  } catch (e) {
    out.error = { ...errInfo(e), name: 'SyntaxError' };
  }
  let raw;
  if (fn) {
    console.log = capture;
    console.info = capture;
    console.warn = capture;
    console.error = capture;
    try {
      raw = await fn(...Object.values(env.args));
      out.result = raw === undefined ? undefined : JSON.parse(normalize(raw));
    } catch (e) {
      out.error = errInfo(e);
    }
    Object.assign(console, orig);
    if (lesson.after) {
      mute();
      try {
        out.after = JSON.parse(normalize(await lesson.after(env.args, raw)));
      } catch (e) {
        out.afterError = String(e.message || e);
      }
    }
  }
  try {
    await env.teardown?.();
  } catch {
    /* ignore */
  }
  out.dataQueries = queries.filter((q) => !isMeta(q));
  return out;
}

/** The playground's checkRun: the lesson's check(ctx) returns a message, or nothing when it passes. */
function checkRun(lesson, run, code) {
  const ctx = {
    result: run.result,
    error: run.error,
    after: run.after,
    logs: run.logs || [],
    code,
    queries: run.queries || [],
    dataQueries: run.dataQueries || [],
    selects: (run.dataQueries || []).filter(
      (q) =>
        /^\s*(SELECT|WITH)\b/i.test(q) ||
        /\.(find|aggregate|count|countDocuments|distinct)\b/.test(q),
    ),
  };
  try {
    const msg = lesson.check(ctx);
    if (msg) return { passed: false, message: msg };
    return { passed: true, message: lesson.success || 'All checks passed. Well done!' };
  } catch (e) {
    return {
      passed: false,
      message: run.error
        ? `Your code threw an error: ${run.error.message.split('\n').filter(Boolean).slice(-1)[0]}`
        : `Check could not read your result (${e.message}). Did you return the right shape?`,
    };
  }
}

export async function check({ step, code, workDir }) {
  const { lesson } = prepared;
  const run = lesson.orm === 'prisma-schema' ? await runSchema(code, workDir) : await runCode(code);
  const verdict = checkRun(lesson, run, code);
  const checks = [
    {
      id: 'result',
      label: verdict.passed ? verdict.message : 'Your code does what the task asks',
      ok: verdict.passed,
      ...(verdict.passed ? {} : { message: verdict.message }),
    },
  ];
  const output = [];
  if (run.error) {
    output.push({
      type: 'text',
      tone: 'error',
      text: `${run.error.name}: ${run.error.message}${run.error.line ? ` (line ${run.error.line})` : ''}`,
    });
  } else if (run.result !== undefined) {
    output.push({ type: 'json', title: 'What your code returned', value: run.result });
  }
  if (run.dataQueries?.length)
    output.push({ type: 'logs', lines: run.dataQueries.map((q) => `› ${q}`).slice(0, 200) });
  if (run.logs?.filter(Boolean).length) output.push({ type: 'logs', lines: run.logs.slice(-200) });
  void step;
  return { checks, output };
}
