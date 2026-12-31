// The Dart plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// It uses the learner's own Dart SDK (harness/sdk.mjs: `dart` on PATH, or the
// one inside Flutter). Each check run is one fresh Dart VM:
//
//   <run folder>/main.dart     the learner's code
//   <run folder>/checks.dart   the step's hidden checks (real Dart, `check: lib`)
//   <run folder>/lab.dart      the plugin's own tiny test library (harness/dart/lab.dart)
//   <run folder>/run.dart      runs the checks and reports each as a JSON line
//
// A small Dart program compiles and starts in well under a second, so there
// is no long-running runner and no snapshot to keep: every run is a new
// process with its own memory cap (`--old_gen_heap_size`), killed when a
// check runs past its limit. Nothing is downloaded at check time: the checks
// use only `dart:` libraries and lab.dart, never pub packages.
//
// A step's files:
//   starter.dart / solution.dart  the learner's file
//   checks.dart                   `void checks() { check('label', () { ... }); }`
//   runner.json                   optional `{ checkMs?, needs? }`: the time limit of
//                                 one check (4000 ms), and a sentence shown when the
//                                 checks can't be compiled against the learner's code
//                                 (a missing class, another signature)
//
// Errors: the Dart front end's compile errors (types, null safety, missing
// cases of a switch) become "Your code compiles" lines with the learner's own
// line number. `dart analyze` runs next to the checks; its warnings (an
// unused variable, a `!` or `?.` that does nothing, dead code) show under the
// checks as notes and never fail a step.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { findDart } from './sdk.mjs';

const FILE = 'main.dart';
/** One check's time limit, unless the step's runner.json says otherwise. */
export const CHECK_MS = 4000;
/** How long past its limit a check may run before the Dart process is killed (an endless loop can't stop itself). */
const GRACE_MS = 1500;
/** How long the analyzer's notes are waited for once the checks are done. */
const ANALYZE_WAIT_MS = 1500;
/** The Dart VM's heap limit for one run, in MB. */
const HEAP_MB = 256;

let sdk = null;
let prepared = null;

const line = (id, label, ok, extra = {}) => ({ id, label, ok, ...extra });
const one = (id, label, message, extra = {}) => ({
  checks: [line(id, label, false, { message })],
  output: [{ type: 'text', tone: 'error', text: message }],
  ...extra,
});

const slug = (s, i) =>
  `check-${i + 1}-` +
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

function parseJson(text, name) {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`The step's ${name} is not valid JSON: ${e.message}`);
  }
}

/** Kills a process and everything it started. */
function killTree(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  try {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
  } catch {
    /* already gone */
  }
  try {
    proc.kill('SIGKILL');
  } catch {
    /* already gone */
  }
}

/** The environment of the Dart processes: the run's own, plus folders Dart's tools write to. */
function dartEnv(job) {
  const home = join(job.root, 'runs', 'home');
  mkdirSync(home, { recursive: true });
  return {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: join(home, 'AppData', 'Local'),
    PUB_CACHE: join(home, 'pub-cache'),
    NO_COLOR: '1',
  };
}

/** Writes the run's files. Returns what `check` needs. */
function setUp(job) {
  const dir = job.workDir;
  const extra = job.step.extra ?? {};
  const settings = parseJson(extra['runner.json'], 'runner.json') ?? {};
  const src = join(job.content, 'harness', 'dart');
  writeFileSync(join(dir, FILE), job.code ?? '');
  writeFileSync(join(dir, 'checks.dart'), extra['checks.dart'] ?? 'void checks() {}\n');
  writeFileSync(join(dir, 'lab.dart'), readFileSync(join(src, 'lab.dart')));
  writeFileSync(join(dir, 'run.dart'), readFileSync(join(src, 'run.dart')));
  // An empty package list of the run's own, so no pubspec further up the disk is picked up.
  mkdirSync(join(dir, '.dart_tool'), { recursive: true });
  writeFileSync(
    join(dir, '.dart_tool', 'package_config.json'),
    JSON.stringify({ configVersion: 2, packages: [] }),
  );
  writeFileSync(
    join(dir, 'analysis_options.yaml'),
    '# The run folder’s own: no lints, only the analyzer’s warnings.\n',
  );
  return {
    dir,
    hasChecks: extra['checks.dart'] !== undefined,
    needs: typeof settings.needs === 'string' ? settings.needs : null,
    checkMs: Math.min(Math.max(Number(settings.checkMs) || CHECK_MS, 500), 30_000),
    env: dartEnv(job),
  };
}

/** Finds Dart and writes the files, before the run's time limit starts. */
export async function prepare(job, env = process.env) {
  sdk = findDart(env);
  if (sdk.ok) prepared = setUp(job);
}

// ------------------------------------------------------------ compile errors

/**
 * The front end's messages: `main.dart:3:11: Error: A value of type …`, then
 * more lines of the same message ("Try …"), the source line and a `^` line.
 */
export function parseCompile(stderr) {
  const out = [];
  let current = null;
  for (const raw of String(stderr ?? '').split(/\r?\n/)) {
    const m = /^(.*?\.dart):(\d+):(\d+): (Error|Warning|Context|Info): (.*)$/.exec(raw);
    if (m) {
      current = {
        file: basename(m[1].replace(/\\/g, '/')),
        line: Number(m[2]),
        column: Number(m[3]),
        kind: m[4],
        message: m[5].trim(),
      };
      out.push(current);
    } else if (current && !current.advice && /^Try /.test(raw)) {
      current.advice = raw.trim();
    }
  }
  return out.filter((e) => e.kind === 'Error');
}

function compileLines(errors, needs) {
  const mine = errors.filter((e) => e.file === FILE);
  if (mine.length) {
    const seen = new Set();
    const lines = [];
    for (const e of mine) {
      const key = `${e.line}:${e.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(
        line(`compile-${lines.length + 1}`, 'Your code compiles', false, {
          message: `${e.message}${e.advice ? ` ${e.advice}` : ''} (your code, line ${e.line})`,
        }),
      );
      if (lines.length === 6) break;
    }
    return lines;
  }
  // Only the checks failed to compile: they call something the code doesn't have, or has differently.
  // The first few different messages: each missing member is its own error.
  const messages = [...new Set(errors.map((e) => e.message))].slice(0, 3).join(' ');
  return [
    line('fits', 'Your code fits the checks', false, {
      message:
        `${needs ? `${needs} ` : ''}The checks could not use your code: ${messages}` +
        (needs
          ? ''
          : ' Keep the names, parameters and return types the task and the starter give.'),
    }),
  ];
}

// ------------------------------------------------------------ the analyzer

/** `dart analyze --format=machine`: SEVERITY|TYPE|CODE|file|line|column|length|message. */
export function parseAnalyze(stdout) {
  const notes = [];
  for (const raw of String(stdout ?? '').split(/\r?\n/)) {
    const parts = [];
    let part = '';
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === '\\' && i + 1 < raw.length) part += raw[++i];
      else if (raw[i] === '|') {
        parts.push(part);
        part = '';
      } else part += raw[i];
    }
    parts.push(part);
    if (parts.length < 8 || !/^(ERROR|WARNING)$/.test(parts[0])) continue;
    if (basename(parts[3].replace(/\\/g, '/')) !== FILE) continue;
    notes.push({
      severity: parts[0],
      code: parts[2].toLowerCase(),
      line: Number(parts[4]),
      message: parts.slice(7).join('|').trim(),
    });
  }
  return notes;
}

/** Starts `dart analyze` on the learner's file; `notes` resolves to its warnings, or [] when it is stopped. */
function startAnalyzer(found, run) {
  let proc;
  let stdout = '';
  let settled = false;
  let settle;
  const notes = new Promise((resolve) => {
    settle = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
  });
  try {
    proc = spawn(found.dart, ['--suppress-analytics', 'analyze', '--format=machine', FILE], {
      cwd: run.dir,
      env: run.env,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    proc.stdout.on('data', (d) => {
      if (stdout.length < 200_000) stdout += d;
    });
    proc.on('error', () => settle([]));
    proc.on('close', () => settle(parseAnalyze(stdout)));
  } catch {
    settle([]);
  }
  return {
    notes,
    stop() {
      settle([]);
      killTree(proc);
    },
  };
}

// ------------------------------------------------------------ one run

const stoppedMessage = (ms) =>
  `Stopped after ${Math.round(ms / 100) / 10} seconds. Is there an endless loop (a while whose condition never becomes false), or a call that never returns?`;

/** Runs run.dart and gathers its events. */
function runChecks(found, run) {
  const mark = `@@LAB:${randomBytes(8).toString('hex')}@@`;
  const id = mark.slice(6, -2);
  const flags = ['--enable-asserts', `--old_gen_heap_size=${HEAP_MB}`];
  const packages = `--packages=${join('.dart_tool', 'package_config.json')}`;
  // `dartvm` is the VM itself; where the SDK has only `dart`, that skips its command-line tool.
  const [exe, args] = found.vm
    ? [found.vm, [...flags, packages, 'run.dart', id, String(run.checkMs)]]
    : [found.dart, ['--disable-dart-dev', ...flags, packages, 'run.dart', id, String(run.checkMs)]];
  return new Promise((resolve) => {
    const state = {
      plan: null,
      results: new Map(),
      running: null,
      logs: [],
      stderr: '',
      error: null,
      done: false,
      killedAt: null,
    };
    let proc;
    let timer;
    let buffer = '';
    const log = (text) => {
      if (state.logs.length < 500) state.logs.push(text);
    };
    const onLine = (raw) => {
      const text = raw.replace(/\r$/, '');
      const at = text.indexOf(mark);
      if (at < 0) {
        if (text) log(text);
        return;
      }
      if (at > 0) log(text.slice(0, at));
      let event;
      try {
        event = JSON.parse(text.slice(at + mark.length));
      } catch {
        return;
      }
      if (event.t === 'plan') state.plan = event.labels;
      else if (event.t === 'log') log(String(event.text));
      else if (event.t === 'error') state.error = String(event.message);
      else if (event.t === 'done') state.done = true;
      else if (event.t === 'start') {
        state.running = event.i;
        clearTimeout(timer);
        const limit = Number(event.limitMs) || run.checkMs;
        timer = setTimeout(() => {
          state.killedAt = { i: event.i, ms: limit };
          killTree(proc);
        }, limit + GRACE_MS);
      } else if (event.t === 'end') {
        clearTimeout(timer);
        state.running = null;
        state.results.set(event.i, event);
      }
    };
    try {
      proc = spawn(exe, args, {
        cwd: run.dir,
        env: run.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (e) {
      resolve({ ...state, spawnError: String(e?.message ?? e) });
      return;
    }
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d) => {
      buffer += d;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        onLine(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
      }
    });
    proc.stderr.on('data', (d) => {
      if (state.stderr.length < 100_000) state.stderr += d;
    });
    proc.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ...state, spawnError: String(e?.message ?? e) });
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (buffer) onLine(buffer);
      resolve({ ...state, code });
    });
  });
}

/** The lines the learner's code and the VM wrote to stderr, without this computer's paths. */
const tidy = (text, dir) =>
  String(text)
    .split(/\r?\n/)
    .filter((l) => !/^#\d+\s+.*\((dart:|file:.*\/(lab|run|checks)\.dart)/.test(l))
    .join('\n')
    .replace(/file:\/\/\/[^\s)]*\/main\.dart:(\d+)(:\d+)?/g, 'your code, line $1')
    .split(dir)
    .join('.')
    .trim();

export async function check(job, env = process.env) {
  if (!sdk) await prepare(job, env);
  if (!sdk.ok) {
    const label =
      sdk.error === 'old-dart' ? 'Dart 3.0 or newer is installed' : 'The Dart SDK is installed';
    return one('dart', label, sdk.message);
  }
  const run = prepared ?? setUp(job);
  const analyzer = startAnalyzer(sdk, run);
  const r = await runChecks(sdk, run);

  const output = [];
  const finish = async (checks, { stopped = false, notes = true } = {}) => {
    if (r.logs.length) output.push({ type: 'logs', lines: r.logs.slice(-200) });
    if (notes) {
      const wait = new Promise((resolve) => setTimeout(() => resolve([]), ANALYZE_WAIT_MS));
      const found = (await Promise.race([analyzer.notes, wait])).filter(
        (n) => n.severity === 'WARNING',
      );
      if (found.length)
        output.push({
          type: 'text',
          tone: 'info',
          text: found
            .slice(0, 5)
            .map((n) => `Analyzer, line ${n.line}: ${n.message}`)
            .join('\n'),
        });
    }
    analyzer.stop();
    return { checks, output, ...(stopped ? { stopped: true } : {}) };
  };

  if (r.spawnError)
    return finish(
      [line('dart', 'Dart starts', false, { message: `Dart did not start: ${r.spawnError}` })],
      {
        notes: false,
      },
    );

  // Nothing ran: the program did not compile.
  if (!r.plan && !r.error) {
    const errors = parseCompile(r.stderr);
    if (errors.length) return finish(compileLines(errors, run.needs), { notes: false });
    if (/Out of Memory|out of memory/.test(r.stderr))
      return finish(
        [
          line('memory', 'Your code stays within its memory', false, {
            message: `Your code used more than ${HEAP_MB} MB of memory and was stopped. Look for a loop that keeps adding to a list or a string.`,
          }),
        ],
        { stopped: true, notes: false },
      );
    return finish(
      [
        line('runs', 'Your code runs', false, {
          message:
            tidy(r.stderr, run.dir).slice(-1500) ||
            `Dart stopped before the checks started (exit code ${r.code}).`,
        }),
      ],
      { notes: false },
    );
  }
  if (r.error)
    return finish([line('checks', 'The checks run', false, { message: tidy(r.error, run.dir) })]);

  const labels = r.plan ?? [];
  const lines = [];
  let stopped = false;
  const outOfMemory = /Out of Memory|out of memory/.test(r.stderr);
  for (const [i, label] of labels.entries()) {
    const got = r.results.get(i);
    if (got?.threw === 'OutOfMemoryError') {
      lines.push(
        line(slug(label, i), label, false, {
          message: `Your code used more than ${HEAP_MB} MB of memory. Look for a loop that keeps adding to a list or a string.`,
        }),
      );
      continue;
    }
    if (got) {
      lines.push(
        line(slug(label, i), label, got.ok === true, {
          ...(got.ok ? {} : { message: String(got.message ?? 'This check failed.') }),
          ...(!got.ok && got.expected !== undefined ? { expected: String(got.expected) } : {}),
          ...(!got.ok && got.got !== undefined ? { got: String(got.got) } : {}),
        }),
      );
      continue;
    }
    // No answer for this check: the process was killed or ended under it.
    let message;
    if (r.killedAt?.i === i) {
      stopped = true;
      message = stoppedMessage(r.killedAt.ms);
    } else if (r.running === i && outOfMemory) {
      stopped = true;
      message = `Your code used more than ${HEAP_MB} MB of memory and was stopped. Look for a loop that keeps adding to a list or a string.`;
    } else if (r.running === i) {
      message =
        `Dart stopped while this check ran (exit code ${r.code}).` +
        (r.stderr.trim() ? `\n${tidy(r.stderr, run.dir).slice(-800)}` : '');
    } else {
      message = 'Not run: an earlier check stopped the program.';
    }
    lines.push(line(slug(label, i), label, false, { message }));
  }
  if (!lines.length)
    lines.push(line('checks', 'The checks run', false, { message: 'This step has no checks.' }));
  return finish(lines, { stopped });
}
