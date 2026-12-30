// The check harness of the C and C++ plugins, run by Offerpath's Node helper
// in a child process per check (docs/learn.md, "The C and C++ runner").
// plugins/c/harness is the source; plugins/cpp/harness is a copy
// (scripts/playgrounds/c-toolchain/sync-harness.mjs).
//
// A check is: compile (clang from the plugin's pack, harness/toolchain.mjs),
// link with the check runtime (rt/lab_rt.c: the checks, a checked heap,
// undefined-behaviour reports), and run the result as WebAssembly in a worker
// thread (harness/worker.mjs) with a tiny WASI that can only print
// (harness/wasi.mjs). Nothing the learner writes runs as a native program.
//
// A step's files (all `check: lib`):
//   starter.c / solution.c     the learner's file: main.c (main.cpp for C++).
//                              Lines `// ==== file: name.c ====` split one
//                              buffer into several files (the linkage lessons);
//                              line numbers in messages are always the buffer's.
//   checks.c / checks.cpp      the checks: `#include "main.c"`, `#include "lab.h"`,
//                              then CHECK("label") { EXPECT_...; } blocks (rt/lab.h)
//   *.h, *.c, *.cpp            given files: headers to include, sources compiled with the rest
//   rules.json                 `[{ pattern, label, message, absent? }]`: the code
//                              (without comments and strings) must match each
//                              regex, or must not when `absent` is true
//   lab.json                   `{ limitMs?, flags?, std? }`: a check's time limit
//                              (5000), extra compiler flags, the language standard
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

import {
  EXCEPTION_FLAGS,
  LIBCXX_CONFIG,
  LIBCXX_QUIET,
  TARGET_FLAGS,
  compileArgs,
  hasToolchain,
  includeFlags,
  linkArgs,
  toolchainPaths,
} from './toolchain.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const RT = join(here, 'rt');
const DEFAULT_LIMIT_MS = 5000;
const COMPILE_LIMIT_MS = 120_000;
const FILE_MARK = /^\/\/ ==== file: (.+?) ====\s*$/;

export const MISSING_TOOLCHAIN =
  'The compiler is missing from this plugin’s download. Remove the plugin and install it again.';

const line = (id, label, ok, extra = {}) => ({ id, label, ok, ...extra });
const one = (id, label, message, output = []) => ({
  checks: [line(id, label, false, { message })],
  output: [{ type: 'text', tone: 'error', text: message }, ...output],
});

/** Runs the pack's Zig (clang, wasm-ld) and collects what it prints. */
function zig(root, args, cwd) {
  return new Promise((done) => {
    const child = spawn(toolchainPaths(root).zig, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let text = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), COMPILE_LIMIT_MS);
    child.stdout.on('data', (d) => (text += d));
    child.stderr.on('data', (d) => (text += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      done({ code: 1, text: String(e?.message ?? e) });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      done({ code: code ?? 1, text });
    });
  });
}

/**
 * The check runtime as object files, compiled once per version of its sources
 * and kept in the pack's `pack-data/cache/` (a check then only links them).
 */
async function runtimeObjects(root, lang) {
  const paths = toolchainPaths(root);
  const sources = lang === 'cpp' ? ['lab_rt.c', 'lab_rt_cxx.cpp'] : ['lab_rt.c'];
  const objects = [];
  for (const name of sources) {
    const cxx = name.endsWith('.cpp');
    const args = [
      ...TARGET_FLAGS,
      ...includeFlags(paths, cxx ? 'cpp' : 'c'),
      ...(cxx ? [...LIBCXX_CONFIG, ...LIBCXX_QUIET, ...EXCEPTION_FLAGS, '-std=c++20'] : ['-std=c17']),
      '-O1',
      '-w',
    ];
    const text = readFileSync(join(RT, name), 'utf8');
    const info = existsSync(paths.info) ? readFileSync(paths.info, 'utf8') : '';
    const key = createHash('sha256')
      .update(JSON.stringify([text, info, TARGET_FLAGS, cxx ? LIBCXX_CONFIG : []]))
      .digest('hex')
      .slice(0, 16);
    const dir = cacheDir(root);
    const object = join(dir, `${name.replace(/\.\w+$/, '')}-${key}.o`);
    if (!existsSync(object)) {
      mkdirSync(dir, { recursive: true });
      const temp = `${object}.${process.pid}.tmp`;
      const r = await zig(root, ['clang', join(RT, name), ...args, '-c', '-o', temp], dir);
      if (r.code !== 0) throw new Error(`The check runtime did not compile:\n${r.text.slice(0, 2000)}`);
      renameSync(temp, object);
    }
    objects.push(object);
  }
  return objects;
}

/**
 * The standard headers, precompiled for these flags: `pack-data/cache/std-<key>.pch`,
 * or null when it can't be made (the files then include the headers the slow way).
 */
async function precompiledHeaders(root, settings) {
  const args = compileArgs({
    root,
    lang: 'cpp',
    std: settings.std,
    source: join(RT, 'lab_std.hpp'),
    output: '',
    flags: userFlags('cpp', settings),
  }).slice(2, -3);
  const paths = toolchainPaths(root);
  const info = existsSync(paths.info) ? readFileSync(paths.info, 'utf8') : '';
  const key = createHash('sha256')
    .update(JSON.stringify([readFileSync(join(RT, 'lab_std.hpp'), 'utf8'), info, args]))
    .digest('hex')
    .slice(0, 16);
  const dir = cacheDir(root);
  const pch = join(dir, `std-${key}.pch`);
  if (existsSync(pch)) return pch;
  mkdirSync(dir, { recursive: true });
  const temp = `${pch}.${process.pid}.tmp`;
  const r = await zig(
    root,
    ['clang', '-x', 'c++-header', join(RT, 'lab_std.hpp'), ...args, '-o', temp],
    dir,
  );
  if (r.code !== 0) return null;
  try {
    renameSync(temp, pch);
  } catch {
    // Another check made it at the same moment.
    rmSync(temp, { force: true });
  }
  return existsSync(pch) ? pch : null;
}

/** Flags every file of a step is compiled with, on top of toolchain.mjs's. */
function userFlags(unit, settings) {
  return [
    // A main() in the learner's code is an ordinary function here: the runtime has the real one.
    '-Dmain=lab_learner_main',
    // C files learn the line of every malloc and free.
    ...(unit === 'c' ? ['-include', join(RT, 'lab_lines.h')] : []),
    ...(settings.flags ?? []),
  ];
}

const settingsOf = (step) => parseJson(step.extra?.['lab.json'], 'lab.json') ?? {};

/** Compiled once, used by every check: inside the pack's own folder, so a new pack starts clean. */
const cacheDir = (root) => join(toolchainPaths(root).packData, 'cache');

const langOf = (step) => (step.extra?.['checks.cpp'] !== undefined ? 'cpp' : 'c');

/**
 * Compiles what every check of a language shares: the check runtime, and for
 * C++ the precompiled standard headers (several seconds, once per install).
 * harness/services.mjs does this when the helper starts, outside any run's
 * time limit; a later call finds the files and returns at once.
 */
export async function warmUp(root, lang, settings = {}) {
  if (!hasToolchain(root)) return;
  await runtimeObjects(root, lang);
  if (lang === 'cpp') await precompiledHeaders(root, settings);
}

/** The same for this step's own settings, before the run's time limit starts. */
export async function prepare(job) {
  await warmUp(job.root, langOf(job.step), settingsOf(job.step));
}

/** Comments and string contents out, so a rule looks at code only. */
export const codeOnly = (code) =>
  code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/.*$/gm, '')
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/'(?:[^'\\\n]|\\.)+'/g, "' '");

/**
 * The learner's buffer as files: `[{ name, text }]`. With `// ==== file: x ====`
 * lines each part is its own file, with a #line directive so the compiler
 * reports the buffer's line numbers.
 */
export function splitFiles(code, lang) {
  const main = lang === 'cpp' ? 'main.cpp' : 'main.c';
  const lines = code.split('\n');
  if (!lines.some((l) => FILE_MARK.test(l))) return { files: [{ name: main, text: code }], split: false };
  const files = [];
  let current = null;
  lines.forEach((text, i) => {
    const m = FILE_MARK.exec(text);
    if (m) {
      current = { name: m[1].trim(), lines: [`#line ${i + 2} "${m[1].trim()}"`] };
      files.push(current);
    } else if (current) current.lines.push(text);
    else if (text.trim()) {
      current = { name: main, lines: [`#line ${i + 1} "${main}"`, text] };
      files.push(current);
    }
  });
  return {
    files: files.map((f) => ({ name: f.name, text: f.lines.join('\n') + '\n' })),
    split: true,
  };
}

/**
 * The compiler runs on this computer, outside the sandbox, so the learner's
 * code may only pull in standard headers and the step's own files: an
 * #include of an absolute or parent path, an #embed and inline assembly
 * (.incbin) could read any file into the program. Returns what was refused, or null.
 */
export function reachesOutside(code) {
  const text = code
    .replace(/\\\r?\n/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, '');
  // '#' can also be written '%:' or '??='.
  for (const m of text.matchAll(/^[ \t]*(?:#|%:|\?\?=)[ \t]*(include_next|include|import|embed)\b(.*)$/gm)) {
    const target = m[2].trim();
    const plain = /^(<[A-Za-z0-9_+./-]+>|"[A-Za-z0-9_+./-]+")$/.test(target);
    if (m[1] === 'embed' || !plain || target.includes('..') || /^["<]\//.test(target))
      return `#${m[1]} ${target}`.trim();
  }
  const asm = /\b(__asm__|__asm|asm)\b/.exec(codeOnly(code));
  return asm ? asm[1] : null;
}

const safeName = (name) => /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.(c|h|cpp|hpp)$/.test(name);
const isSource = (name) => /\.(c|cpp)$/.test(name);

/** clang's and the linker's output as `[{ file, line, severity, message, snippet }]`. */
export function parseDiagnostics(text) {
  const found = [];
  let current = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const m = /^(?:\.[\\/])?((?:[A-Za-z]:)?[^:\n]+?):(\d+):(\d+): (fatal error|error|warning|note): (.*)$/.exec(raw);
    if (m) {
      current = {
        file: m[1].split(/[\\/]/).pop(),
        line: Number(m[2]),
        severity: m[4] === 'fatal error' ? 'error' : m[4],
        message: m[5],
        snippet: [],
      };
      found.push(current);
      continue;
    }
    const ld = /^(?:wasm-ld|zig|ld\.lld)[^:]*: (error|warning): (.*)$/.exec(raw);
    if (ld) {
      current = { file: '', line: 0, severity: ld[1], message: ld[2], snippet: [], linker: true };
      found.push(current);
      continue;
    }
    if (/^In file included from |^\d+ (error|warning)s? generated|^\s*$/.test(raw)) continue;
    if (current && current.snippet.length < 3) current.snippet.push(raw);
  }
  return found;
}

/** One diagnostic as the learner reads it: "line 12: error: ..." with the source line under it. */
function describe(d, mine) {
  const where = d.linker
    ? ''
    : mine.has(d.file)
      ? `line ${d.line}: `
      : `${d.file} line ${d.line}: `;
  const head = `${where}${d.severity}: ${d.message}`;
  return [head, ...d.snippet].join('\n');
}

/** The first error, rewritten when it is about how the checks use the learner's code. */
function firstError(errors, mine, sources = {}) {
  const e = errors[0];
  if (e.linker) {
    const missing = /undefined symbol: (.+)$/.exec(e.message);
    if (missing)
      return `The checks call ${missing[1].trim()}, but your code only declares it or does not have it. Write its body, with the name from the task.`;
    if (/duplicate symbol/.test(e.message))
      return `${e.message}. Is the same function or variable defined in two files, or in a header without "static" or "inline"?`;
    return e.message;
  }
  if (mine.has(e.file)) return `line ${e.line}: ${e.message}`;
  const name = /(?:undeclared (?:function|identifier)|no member named|unknown type name) '([^']+)'/.exec(
    e.message,
  );
  if (name)
    return `The checks use ${name[1]}, but your code does not have it. Keep the names from the task. (${e.message})`;
  // The lines of the checks that lead up to the error: how the learner's code is used there.
  const lines = sources[e.file]?.split('\n').slice(Math.max(0, e.line - 3), e.line) ?? [];
  const shown = lines.length
    ? lines.join('\n')
    : (e.snippet[0] ?? '').replace(/^\s*\d+ \| /, '').trim();
  return `Your code compiles alone, but not with the checks, which use it like this:\n${shown}\nThe compiler says: ${e.message}`;
}

function parseJson(text, name) {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`The step's ${name} is not valid JSON: ${e.message}`);
  }
}

const quoted = (names) => names.map((n) => `\`${n}\``);

/** Why a run ended without an answer from the program. */
function trapMessage(r, stderr) {
  const trap = String(r.trap ?? '');
  const inFn = r.frames?.length ? ` (in ${quoted(r.frames).join(', called from ')})` : '';
  const last = stderr.at(-1) ?? '';
  if (r.exit !== null && r.exit !== undefined)
    return `Your code ended the program with exit(${r.exit}) before the check was over. A function under test should return, not exit.`;
  if (/Maximum call stack|call stack size/i.test(trap))
    return `Stack overflow${inFn}: the calls went too deep. Is there a recursion without a base case?`;
  if (/out of bounds/i.test(trap) && /memory/i.test(trap)) {
    if (typeof r.stackPointer === 'number' && r.stackPointer < 8192)
      return `Stack overflow${inFn}: the stack is full. Is there a recursion that never stops, or a very large local array?`;
    return `Your code read or wrote memory far outside the program${inFn}: the pointer is invalid. The usual causes: a pointer that was never set, a pointer read from freed memory, or an index that is huge or negative.`;
  }
  if (/null function|signature mismatch|table index|indirect call/i.test(trap))
    return `Your code called through a function pointer that is NULL, was never set, or does not have the type of the function it points to${inFn}.`;
  if (/divide by zero/i.test(trap)) return `Integer division by zero${inFn}.`;
  if (/integer overflow/i.test(trap))
    return `Integer overflow in a division${inFn}: INT_MIN / -1 has no result.`;
  if (trap === 'exception')
    return 'An exception was thrown outside every try block (for example from a global’s constructor), so the program ended.';
  if (/unreachable/i.test(trap)) {
    if (/Assertion failed/i.test(last)) return `An assert in the code failed: ${last}`;
    if (/libc\+\+abi|terminat/i.test(last)) return `The program was ended by std::terminate: ${last}`;
    return `Your code stopped the program with abort()${inFn}${last ? `: ${last}` : '.'}`;
  }
  return `The program crashed${inFn}: ${trap}`;
}

/** A failure the runtime reported, as the check's message. */
function failMessage(f) {
  let text = f.message;
  // libc++'s own assertion: ".../vector:1436: libc++ Hardening assertion __n < size() failed: vector[] index out of bounds"
  if (f.kind === 5) {
    const m = /assertion (.+?) failed: (.*)$/s.exec(text);
    text = m
      ? `The standard library stopped your code: ${m[2].trim()} (it checked \`${m[1].trim()}\`).`
      : `The standard library stopped your code: ${text.trim()}`;
  }
  const noticed = f.frames?.length && f.kind !== 0 ? quoted(f.frames).join(', called from ') : '';
  if (noticed) text += ` Noticed in ${noticed}.`;
  // C code has the line of the malloc already; for C++ the function is what we know.
  if (
    f.allocatedIn?.length &&
    !/allocated at (\S+ )?line \d/.test(text) &&
    quoted(f.allocatedIn).join(', called from ') !== noticed
  )
    text += ` The block was allocated in ${quoted(f.allocatedIn).join(', called from ')}.`;
  return text;
}

/** Runs the program's checks in a worker; a check past its time ends the worker and the next one goes on. */
async function runChecks(wasm, limitMs) {
  const results = [];
  let list = null;
  let startAt = 0;
  let listProblem = null;
  for (;;) {
    const outcome = await new Promise((done) => {
      const worker = new Worker(new URL('./worker.mjs', import.meta.url), {
        workerData: { wasm, startAt },
        // The program's own memory is WebAssembly memory, capped at link time; this is for the thread's JS.
        resourceLimits: { maxOldGenerationSizeMb: 96, stackSizeMb: 2 },
      });
      let running = null;
      let timer = null;
      let settled = false;
      const settle = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate();
        done(value);
      };
      // The list itself can hang too (a loop in a global's constructor).
      timer = setTimeout(() => settle({ stopped: running ?? -1 }), limitMs + 5000);
      worker.on('message', (m) => {
        if (m.type === 'list') {
          list ??= m.checks;
          if (m.problem) listProblem = { trap: m.problem, lines: m.lines };
        } else if (m.type === 'start') {
          running = m.index;
          clearTimeout(timer);
          timer = setTimeout(() => settle({ stopped: m.index }), limitMs);
        } else if (m.type === 'end') {
          results[m.index] = m.result;
          running = null;
          clearTimeout(timer);
        } else if (m.type === 'finished') settle({ finished: true });
      });
      worker.on('error', (e) => settle({ crashed: String(e?.message ?? e), at: running }));
      worker.on('exit', () => settle({ crashed: 'The check program stopped.', at: running }));
    });
    if (outcome.finished || !list) return { list: list ?? [], results, listProblem, outcome };
    const at = outcome.stopped ?? outcome.at;
    if (at === null || at === undefined || at < 0) return { list, results, listProblem, outcome };
    results[at] = outcome.crashed
      ? { fails: [], notes: [], lines: [], done: null, trap: outcome.crashed }
      : { fails: [], notes: [], lines: [], done: null, stopped: true };
    startAt = at + 1;
    if (startAt >= list.length) return { list, results, listProblem, outcome: { finished: true } };
  }
}

export async function check(job) {
  const { step, code, root, workDir } = job;
  if (!hasToolchain(root)) return one('toolchain', 'The compiler is installed', MISSING_TOOLCHAIN);
  const extra = step.extra ?? {};
  const lang = langOf(step);
  const checksName = lang === 'cpp' ? 'checks.cpp' : 'checks.c';
  if (extra[checksName] === undefined)
    return one('checks', 'The step has checks', 'This step has no checks.c or checks.cpp.');
  const settings = settingsOf(step);
  const rules = parseJson(extra['rules.json'], 'rules.json') ?? [];
  const limitMs = Math.min(Math.max(settings.limitMs ?? DEFAULT_LIMIT_MS, 500), 20_000);

  // The files: the learner's, then the step's own.
  const { files, split } = splitFiles(code, lang);
  const bad = files.find((f) => !safeName(f.name));
  if (bad)
    return one('files', 'Your files have plain names', `"${bad.name}" is not a file name this step can use. Keep the "// ==== file: ... ====" lines as they are.`);
  const refused = reachesOutside(code);
  if (refused)
    return one(
      'includes',
      'Your code uses only standard headers and this step’s files',
      `${refused} is not available in this lab. Include standard headers with angle brackets (<stdio.h>, <vector>) and the step's own files by their plain name.`,
    );
  const mine = new Set(files.map((f) => f.name));
  for (const f of files) writeFileSync(join(workDir, f.name), f.text);
  const given = [];
  for (const [name, text] of Object.entries(extra)) {
    if (name === 'rules.json' || name === 'lab.json' || !safeName(name)) continue;
    writeFileSync(join(workDir, name), text);
    if (isSource(name) && name !== checksName) given.push(name);
  }

  // Rules look at the code as text.
  const bare = codeOnly(code);
  const ruleLines = rules.map((rule, i) => {
    const hit = new RegExp(rule.pattern, rule.flags ?? 'm').test(bare);
    const ok = rule.absent ? !hit : hit;
    return line(`rule-${i + 1}`, rule.label, ok, ok ? {} : { message: rule.message });
  });

  // Compile every file, then link.
  const units = [checksName, ...given, ...(split ? files.map((f) => f.name).filter(isSource) : [])];
  const started = Date.now();
  let runtime;
  try {
    runtime = await runtimeObjects(root, lang);
  } catch (e) {
    return one('runtime', 'The check runtime is ready', String(e?.message ?? e));
  }
  const pch = lang === 'cpp' ? await precompiledHeaders(root, settings) : null;
  const compile = (name, withPch) => {
    const unit = name.endsWith('.cpp') ? 'cpp' : 'c';
    return zig(
      root,
      compileArgs({
        root,
        lang: unit,
        std: unit === lang ? settings.std : undefined,
        source: name,
        output: `${name}.o`,
        include: ['.', RT],
        flags: [
          ...userFlags(unit, unit === lang ? settings : {}),
          ...(withPch && unit === 'cpp' ? ['-include-pch', withPch] : []),
        ],
      }),
      workDir,
    );
  };
  const compiled = await Promise.all(
    units.map(async (name) => {
      const r = await compile(name, pch);
      // A precompiled header from another build of the headers: compile without it.
      if (r.code !== 0 && pch && /precompiled header|PCH file|\.pch/i.test(r.text)) {
        rmSync(pch, { force: true });
        return compile(name, null);
      }
      return r;
    }),
  );
  const diagnostics = compiled.flatMap((r) => parseDiagnostics(r.text));
  let errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning' && mine.has(d.file));
  const warningText = warnings.length
    ? [
        {
          type: 'text',
          tone: 'info',
          text: `Compiler warnings (the code still runs):\n${[...new Set(warnings.map((w) => describe(w, mine)))].slice(0, 6).join('\n')}`,
        },
      ]
    : [];
  const failedUnit = compiled.find((r) => r.code !== 0);
  if (failedUnit && !errors.length)
    errors = [{ file: '', line: 0, severity: 'error', message: failedUnit.text.trim().slice(0, 1500) || 'The compiler stopped.', snippet: [], linker: true }];
  if (errors.length) {
    // Errors in the learner's own lines first: those are the ones to fix.
    errors.sort((a, b) => Number(mine.has(b.file)) - Number(mine.has(a.file)));
    const shown = [...new Set(errors.map((d) => describe(d, mine)))].slice(0, 6).join('\n\n');
    return {
      checks: [...ruleLines, line('compile', 'Your code compiles', false, { message: firstError(errors, mine, extra) })],
      output: [{ type: 'text', tone: 'error', text: shown }, ...warningText],
    };
  }
  const linked = await zig(
    root,
    linkArgs({ root, lang, objects: [...units.map((n) => `${n}.o`), ...runtime], output: 'program.wasm' }),
    workDir,
  );
  if (linked.code !== 0) {
    const linkErrors = parseDiagnostics(linked.text).filter((d) => d.severity === 'error');
    const message = linkErrors.length ? firstError(linkErrors, mine, extra) : linked.text.trim().slice(0, 1500);
    return {
      checks: [...ruleLines, line('link', 'Your code links', false, { message })],
      output: [{ type: 'text', tone: 'error', text: linkErrors.map((d) => d.message).slice(0, 8).join('\n') || message }, ...warningText],
    };
  }
  const buildMs = Date.now() - started;

  // Run.
  const wasm = readFileSync(join(workDir, 'program.wasm'));
  const ranAt = Date.now();
  const { list, results, listProblem } = await runChecks(wasm, limitMs);
  const runMs = Date.now() - ranAt;
  const checks = [...ruleLines];
  const logs = [];
  const notes = [];
  if (!list.length) {
    const why = listProblem
      ? trapMessage({ trap: listProblem.trap }, (listProblem.lines ?? []).map((l) => l.err ?? l.out))
      : 'The program did not start. Is there an endless loop in a global variable’s initialiser?';
    return {
      checks: [...ruleLines, line('start', 'The program starts', false, { message: why })],
      output: [{ type: 'text', tone: 'error', text: why }, ...warningText],
    };
  }
  list.forEach((item, i) => {
    const r = results[i];
    const id = `check-${i + 1}`;
    if (!r) {
      checks.push(line(id, item.label, false, { message: 'Not run: the check before it stopped the program.' }));
      return;
    }
    const printed = (r.lines ?? []).map((l) => (l.err !== undefined ? `[stderr] ${l.err}` : l.out));
    if (printed.length) logs.push(`── ${item.label} ──`, ...printed);
    if (r.dropped) logs.push(`(${r.dropped} more bytes of output are not shown)`);
    for (const n of r.notes ?? []) if (!notes.includes(n)) notes.push(n);
    if (r.stopped) {
      checks.push(
        line(id, item.label, false, {
          message: `Stopped after ${limitMs / 1000} seconds. Is there an endless loop (a condition that never becomes false, or a list that points back to itself)?`,
        }),
      );
      return;
    }
    const first = r.fails?.[0];
    if (first) {
      checks.push(
        line(id, item.label, false, {
          ...(first.expected !== undefined ? { expected: first.expected } : {}),
          ...(first.got !== undefined ? { got: first.got } : {}),
          message: failMessage(first),
        }),
      );
      for (const more of r.fails.slice(1, 4)) {
        const text = `${item.label}: also, ${failMessage(more)}`;
        if (!notes.includes(text)) notes.push(text);
      }
      return;
    }
    if (r.done === true) {
      checks.push(line(id, item.label, true));
      return;
    }
    const stderr = (r.lines ?? []).filter((l) => l.err !== undefined).map((l) => l.err);
    checks.push(line(id, item.label, false, { message: trapMessage(r, stderr) }));
  });

  const output = [...warningText];
  for (const text of notes.slice(0, 6)) output.push({ type: 'text', tone: 'info', text });
  if (logs.length) output.push({ type: 'logs', lines: logs.slice(0, 300) });
  output.push({
    type: 'text',
    tone: 'info',
    text: `Compiled and linked in ${(buildMs / 1000).toFixed(1)} s; ${list.length} check${list.length === 1 ? '' : 's'} ran in ${(runMs / 1000).toFixed(1)} s in a WebAssembly sandbox with a checked heap.`,
  });
  return { checks, output };
}
