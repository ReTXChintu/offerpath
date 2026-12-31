// The Go plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "The Go runner").
//
// One check run, with the pack's own Go tools (harness/toolchain.mjs):
//   1. the editor's buffer becomes files (`// ==== file: money/money.go ====`
//      starts one), and the step's checks.go joins the learner's package;
//   2. compile (0.1 s) and link (0.4 s) against the compiled standard library,
//      the race detector's one when the step asks for it;
//   3. the program runs once per check, so a crash, a stuck goroutine or a
//      changed package variable never reaches the next check;
//   4. go vet looks at the learner's files meanwhile.
//
// A step's files (all `check: lib`):
//   starter.go / solution.go   the learner's buffer
//   checks.go                  `func Checks() { lab.Check("label", func(t *lab.T) { ... }) }`
//                              (harness/go/lab/lab.go); its package line follows the learner's
//   any other .go file         compiled into the learner's package too
//   step.json                  optional:
//     race      true: with the race detector; a data race fails the check it happens in
//     vet       true: go vet's findings are a red check, not a note
//     checkMs   the time limit of one check (4000)
//     needs     a sentence for when the checks can't be compiled against the learner's code
//     module    the module's name, for steps with several packages ("shop")
//     swap      { "price.go": "price_mutants.go" }: the step's file instead of the
//               learner's, for steps where the learner writes the tests
//     escapes   true: shows what the compiler puts on the heap (-gcflags=-m)
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { join } from 'node:path';

import { compile, findGo, goEnv, importcfg, libraryFiles, link, NO_PACK, run, vet } from './toolchain.mjs';

export const CHECK_MS = 4000;
/** How long past its limit a check's process may live: the virus scanner reads a new program before it starts. */
const GRACE_MS = 20_000;
/** After this many checks that had to be stopped, the rest are not tried. */
const MAX_STOPPED = 2;
/** How long vet's notes are waited for once the checks are done. */
const VET_WAIT_MS = 2000;
const EXE = process.platform === 'win32' ? '.exe' : '';
const CHECKS = 'lab_checks.go';

const line = (id, label, ok, extra = {}) => ({ id, label, ok, ...extra });
const slug = (s, i) =>
  `check-${i + 1}-` +
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

// ------------------------------------------------------------ the buffer

const MARKER = /^\s*\/\/ ==== file: (.+?) ====\s*$/;
const FILE_NAME = /^(?:[a-z][\w-]*\/)*[A-Za-z]\w*\.go$/;

/** Splits the buffer: `[{ name, text, line }]`, `line` being where the file starts in the buffer (1-based). */
export function splitFiles(code) {
  const files = [];
  let current = { name: 'main.go', lines: [], line: 1 };
  const push = () => {
    if (current.name !== 'main.go' || current.lines.some((l) => l.trim())) files.push(current);
  };
  for (const [i, text] of String(code ?? '').replace(/\r\n?/g, '\n').split('\n').entries()) {
    const m = MARKER.exec(text);
    if (m) {
      push();
      current = { name: m[1].trim(), lines: [], line: i + 2 };
    } else current.lines.push(text);
  }
  push();
  return files.map((f) => ({ name: f.name, text: f.lines.join('\n') + '\n', line: f.line }));
}

/** Go code without its comments and strings, for reading the package and import lines. */
const bare = (text) => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
export const packageOf = (text) => /^\s*package\s+([A-Za-z_]\w*)/.exec(bare(text))?.[1] ?? null;
export function importsOf(text) {
  const out = [];
  const head = bare(text);
  for (const m of head.matchAll(/^\s*import\s*(?:\(([^)]*)\)|([^\n]*))/gm))
    for (const s of (m[1] ?? m[2]).matchAll(/"([^"\n]+)"|`([^`\n]+)`/g)) out.push(s[1] ?? s[2]);
  return out;
}

/** The step's packages in the order to compile them, the root one last; or `{ error }`. */
export function plan(files, moduleName) {
  const dirs = new Map();
  for (const f of files) {
    if (!FILE_NAME.test(f.name)) return { error: `"${f.name}" is not a Go file name this lab can use.` };
    const dir = posix.dirname(f.name);
    if (!dirs.has(dir)) dirs.set(dir, []);
    dirs.get(dir).push(f);
  }
  if (!dirs.has('.')) dirs.set('.', []);
  const pathOf = (dir) => (dir === '.' ? moduleName : `${moduleName}/${dir}`);
  const byPath = new Map([...dirs.keys()].map((d) => [pathOf(d), d]));
  const order = [];
  const state = new Map();
  let cycle = null;
  const visit = (dir, from) => {
    if (state.get(dir) === 'done' || cycle) return;
    if (state.get(dir) === 'open') {
      cycle = [...from.slice(from.indexOf(dir)), dir].map(pathOf);
      return;
    }
    state.set(dir, 'open');
    for (const f of dirs.get(dir))
      for (const imported of importsOf(f.text)) if (byPath.has(imported)) visit(byPath.get(imported), [...from, dir]);
    state.set(dir, 'done');
    order.push(dir);
  };
  for (const dir of dirs.keys()) if (dir !== '.') visit(dir, []);
  visit('.', []);
  if (cycle)
    return { error: `Import cycle: ${cycle.join(' → ')}. Go refuses packages that import each other; move what both need into a third one.` };
  return { packages: order.map((dir) => ({ dir, path: pathOf(dir), files: dirs.get(dir) })) };
}

// ------------------------------------------------------------ messages

/** `step/main.go:5:2: message`, with more lines after a tab. */
export function parseCompile(text) {
  const out = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    // A //line directive in a folder gives a Windows path: money\money.go.
    const m = /^(?:step[\\/])?(.+?\.go):(\d+)(?::(\d+))?: (.*)$/.exec(raw);
    if (m) out.push({ file: m[1].replace(/\\/g, '/'), line: Number(m[2]), message: m[4].trim() });
    else if (out.length && /^\s+\S/.test(raw)) out.at(-1).message += ` ${raw.trim()}`;
  }
  return out.filter((e) => e.message !== 'too many errors');
}

/** One more sentence for the messages a newcomer to Go meets first. */
function explain(message) {
  const lost = /^could not import (\S+)/.exec(message);
  if (lost)
    return `The package "${lost[1]}" can't be imported here: this lab has Go's standard library only, without a few rarely used packages.`;
  if (/^declared and not used/.test(message)) return `${message}. Go refuses an unused variable: use it, or remove it.`;
  if (/imported and not used/.test(message)) return `${message}. Go refuses an unused import: remove it.`;
  if (/^missing return/.test(message)) return `${message}: some way through this function ends without returning a value.`;
  if (/non-name .* on left side of :=/.test(message)) return `${message}. Use = to assign to a field or an element.`;
  if (/^no new variables on left side of :=/.test(message)) return `${message}. The variable exists already: use = to change it.`;
  return message;
}

const many = (files) => files.length > 1;
const at = (files, file, n) => (many(files) ? `${file}, line ${n}` : `your code, line ${n}`);

function compileLines(errors, files, needs) {
  const names = new Set(files.map((f) => f.name));
  const mine = errors.filter((e) => names.has(e.file));
  if (mine.length) {
    const seen = new Set();
    const lines = [];
    for (const e of mine) {
      const key = `${e.file}:${e.line}:${e.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(line(`compile-${lines.length + 1}`, 'Your code compiles', false, { message: `${explain(e.message)} (${at(files, e.file, e.line)})` }));
      if (lines.length === 6) break;
    }
    return lines;
  }
  // Only the checks failed to compile: they use something the code doesn't have, or has differently.
  const messages = [...new Set(errors.map((e) => e.message.replace(/^undefined: (\S+)$/, 'your code has no $1')))].slice(0, 3);
  return [
    line('fits', 'Your code fits the checks', false, {
      message:
        `${needs ? `${needs} ` : ''}The checks could not use your code: ${messages.join('; ')}.` +
        (needs ? '' : ' Keep the names, parameters and return types that the task and the starter give.'),
    }),
  ];
}

/** The learner's first line in a piece of a stack trace. */
function placeIn(trace, files) {
  for (const m of trace.matchAll(/^\s+(?:step[\\/])?(\S+?\.go):(\d+)(?: \+0x[\da-f]+)?\s*$/gm)) {
    const file = m[1].replace(/\\/g, '/');
    if (files.some((f) => f.name === file)) return { file, line: Number(m[2]) };
  }
  return null;
}

/** Why the program ended by itself in the middle of a check. */
export function crashMessage(stderr, code, files) {
  const text = String(stderr);
  const place = (from) => {
    const p = placeIn(text.slice(from), files);
    return p ? ` (${at(files, p.file, p.line)})` : '';
  };
  if (/goroutine stack exceeds|fatal error: stack overflow/.test(text))
    return `The stack overflowed: a function keeps calling itself and never stops${place(0)}.`;
  if (/fatal error: concurrent map/.test(text)) {
    const i = text.search(/fatal error: concurrent map/);
    const what = /fatal error: (concurrent map [^\n]*)/.exec(text)[1];
    return `fatal error: ${what}. Two goroutines used the same map at the same time; Go ends the program when it notices${place(i)}.`;
  }
  if (/out of memory|cannot allocate memory/i.test(text)) return 'Your code asked for more memory than there is and was stopped.';
  const fatal = /^fatal error: ([^\n]*)/m.exec(text);
  if (fatal) return `fatal error: ${fatal[1]}${place(fatal.index)}.`;
  const panic = /^panic: ([\s\S]*?)(?:\n\n|\ngoroutine |$)/m.exec(text);
  if (panic)
    return `A goroutine panicked, and that ends the whole program: ${panic[1].trim().slice(0, 400)}${place(panic.index)}`;
  return `Your code ended the program (exit code ${code}). Is there an os.Exit or a log.Fatal?`;
}

/** The first data race in the detector's report: `{ text, message }`, or null. */
export function raceReport(stderr, files) {
  const m = /WARNING: DATA RACE\n([\s\S]*?)\n==================/.exec(String(stderr).replace(/\r/g, ''));
  if (!m) return null;
  const parts = m[1].split(/\n\n/);
  const access = parts
    .map((p) => {
      const kind = /^(Read|Write|Previous read|Previous write|Atomic read|Atomic write|Previous atomic \w+) at /i.exec(p);
      // A map read's report leaves out the function that reads (Go 1.27): then there is no line to name.
      return kind && { kind: /write/i.test(kind[1]) ? 'writes' : 'reads', where: placeIn(p, files), what: /mapaccess|mapassign|mapiter|mapclear/.test(p) ? 'map' : 'memory' };
    })
    .filter(Boolean)
    .sort((x, y) => Boolean(y.where) - Boolean(x.where));
  // The two accesses say it all; where the goroutines were started is mostly the lab's own code.
  const text = parts
    .slice(0, 2)
    .join('\n\n')
    .split('\n')
    .map((l) => l.replace(/ at 0x[\da-f]+ by/, ' by').replace(/ \+0x[\da-f]+$/, ''))
    .join('\n');
  if (access.length < 2 || !access[0].where) return { text, message: null };
  const [a, b] = access;
  const same = b.where && a.where.file === b.where.file && a.where.line === b.where.line;
  return {
    text,
    message: same
      ? `Data race: two goroutines run the same line at the same time without a lock, and one of them ${[a, b].some((x) => x.kind === 'writes') ? 'writes' : 'reads'} (${at(files, a.where.file, a.where.line)}).`
      : `Data race: one goroutine ${a.kind} (${at(files, a.where.file, a.where.line)}) while another ${b.kind} the same ${b.what}${b.where ? ` (${at(files, b.where.file, b.where.line)})` : ''}, with nothing between them that puts one before the other.`,
  };
}

// ------------------------------------------------------------ one run

const failed = (id, label, message) => ({
  checks: [line(id, label, false, { message })],
  output: [{ type: 'text', tone: 'error', text: message }],
});

function settingsOf(job) {
  const text = job.step.extra?.['step.json'];
  if (text === undefined) return {};
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`The step's step.json is not valid JSON: ${e.message}`);
  }
}

/** Compiles and links the step's program: `{ exe }`, or `{ checks, output }` when it doesn't compile. */
async function buildProgram(job, go, settings, files) {
  const cwd = job.workDir;
  const env = goEnv(join(cwd, 'tmp'));
  const race = settings.race === true;
  const mode = race ? 'race' : 'plain';
  const extra = job.step.extra ?? {};
  const swap = settings.swap ?? {};

  const planned = plan(files, settings.module ?? 'step');
  if (planned.error) return { checks: [line('files', 'Your code compiles', false, { message: planned.error })], output: [] };
  const library = libraryFiles(go, mode, job.services.lab[mode]);
  const root = planned.packages.at(-1);
  const packageName = root.files.map((f) => packageOf(f.text)).find(Boolean) ?? 'step';

  const write = (name, text) => {
    mkdirSync(join(cwd, posix.dirname(name)), { recursive: true });
    writeFileSync(join(cwd, name), text);
  };
  for (const f of files) {
    const text = f.name in swap ? extra[swap[f.name]] : f.text;
    // Messages name the line in the editor's buffer, not the one in the file.
    write(f.name, f.name in swap || f.line === 1 ? text : `//line ${posix.basename(f.name)}:${f.line}\n${text}`);
  }
  const rootFiles = root.files.map((f) => f.name);
  const add = (name, text) => {
    write(name, text.replace(/^package\s+\w+/m, `package ${packageName}`));
    rootFiles.push(name);
  };
  add(CHECKS, extra['checks.go'] ?? 'package step\n\nfunc Checks() {}\n');
  for (const [name, text] of Object.entries(extra))
    if (name.endsWith('.go') && name !== 'checks.go' && !Object.values(swap).includes(name)) add(name, text);
  const tests = root.files
    .filter((f) => f.name.endsWith('_test.go'))
    .flatMap((f) => [...bare(f.text).matchAll(/^func\s+(Test(?:[^a-z\s(]\w*)?)\s*\(/gm)].map((m) => m[1]));
  if (tests.length)
    add(
      'lab_tests.go',
      `package step\n\nimport (\n\t"labtest"\n\t"testing"\n)\n\nfunc init() {\n\tlabtest.Tests = []testing.InternalTest{\n${tests.map((t) => `\t\t{Name: ${JSON.stringify(t)}, F: ${t}},\n`).join('')}\t}\n}\n`,
    );

  const output = [];
  for (const [i, p] of planned.packages.entries()) {
    const isRoot = p === root;
    write(`cfg/${i}`, importcfg(library));
    const out = join(cwd, 'cfg', `${i}.a`);
    const r = await compile(go, {
      cwd,
      env,
      name: p.path,
      files: isRoot ? rootFiles : p.files.map((f) => f.name),
      cfg: `cfg/${i}`,
      out,
      race,
      // Without inlining, every line in a race report is the one that was written.
      flags: [...(settings.escapes ? ['-m'] : []), ...(race ? ['-l'] : [])],
      trim: 'step',
    });
    const text = r.stdout + r.stderr;
    if (r.code !== 0) {
      const errors = parseCompile(text);
      return {
        checks: errors.length
          ? compileLines(errors, files, settings.needs)
          : [line('compile', 'Your code compiles', false, { message: (r.error ?? text.trim().slice(0, 1500)) || 'The compiler stopped.' })],
        output,
      };
    }
    if (settings.escapes) {
      const names = new Set(files.map((f) => f.name));
      const notes = parseCompile(text)
        .filter((e) => names.has(e.file) && /escapes to heap|moved to heap/.test(e.message))
        .map((e) => `${at(files, e.file, e.line)}: ${e.message.replace(/:$/, '')}`);
      output.push({ type: 'text', tone: 'info', text: notes.length ? `The compiler's escape analysis:\n${[...new Set(notes)].slice(0, 12).join('\n')}` : 'The compiler’s escape analysis: nothing of yours goes to the heap.' });
    }
    library[p.path] = out;
  }

  // On Windows the race detector's library finds its DLLs through this package (deps/build-pack.mjs).
  const cgo = race && library['runtime/cgo'] ? '\t_ "runtime/cgo"\n' : '';
  write(
    'cfg/main.go',
    `package main\n\nimport (\n\tstep ${JSON.stringify(root.path)}\n\t"lab"\n${cgo})\n\nfunc main() { lab.Main(step.Checks, ${[packageName, ...files.map((f) => f.name)].map((n) => JSON.stringify(n)).join(', ')}) }\n`,
  );
  write('cfg/main', importcfg(library));
  const main = join(cwd, 'cfg', 'main.a');
  const exe = join(cwd, `step${EXE}`);
  const m = await compile(go, { cwd, env, name: 'main', files: ['cfg/main.go'], cfg: 'cfg/main', out: main, race });
  if (m.code !== 0) throw new Error(`The lab's own program did not compile: ${m.error ?? m.stdout + m.stderr}`);
  const l = await link(go, { cwd, env, main, cfg: 'cfg/main', out: exe, race });
  if (l.code !== 0)
    return {
      checks: [line('link', 'Your code links', false, { message: (l.error ?? (l.stdout + l.stderr).trim().slice(0, 1500)) || 'The linker stopped.' })],
      output,
    };
  return { exe, env, output, tests, vetFiles: root.files.map((f) => f.name), library, root };
}

/** Runs one check in a process of its own. */
async function runCheck(built, job, index, checkMs) {
  const mark = `@@LAB:${randomBytes(8).toString('hex')}@@`;
  const env = { ...built.env, GORACE: 'atexit_sleep_ms=0 exitcode=0 history_size=2', GOTRACEBACK: 'all', GOMAXPROCS: '4' };
  const r = await run(built.exe, [mark, String(index), String(checkMs)], { cwd: join(job.workDir, 'tmp'), env, timeoutMs: checkMs + GRACE_MS });
  const events = {};
  const logs = [];
  for (const raw of r.stdout.split(/\r?\n/)) {
    if (raw.startsWith(mark)) {
      const m = /^(plan|end)(.*)$/.exec(raw.slice(mark.length));
      try {
        if (m) events[m[1]] = JSON.parse(m[2]);
      } catch {
        /* cut off */
      }
    } else if (raw.trim()) logs.push(raw);
  }
  return { ...r, ...events, logs };
}

/** What the program wrote to stderr, without crash and race reports. */
const plainStderr = (text) =>
  text
    .replace(/\r/g, '')
    .replace(/==================\nWARNING: DATA RACE\n[\s\S]*?\n==================\n?/g, '')
    .replace(/^Found \d+ data race\(s\)\n?/gm, '')
    .replace(/^(panic: |fatal error: |runtime: goroutine stack exceeds)[\s\S]*$/m, '')
    .split('\n')
    .filter((l) => l.trim());

export async function check(job) {
  const go = findGo(job.root);
  if (!go) return failed('go', 'The Go tools are installed', NO_PACK);
  const settings = settingsOf(job);
  const files = splitFiles(job.code);
  if (!files.length) return failed('empty', 'There is code to check', 'The editor is empty. "Reset" brings the starter back.');
  const built = await buildProgram(job, go, settings, files);
  if (!built.exe) return { checks: built.checks, output: built.output };

  const vetting = vet(go, {
    cwd: job.workDir,
    env: built.env,
    name: built.root.path,
    // The step's own files belong to the package too: without them the learner's may not type-check.
    files: [...built.vetFiles, CHECKS, ...Object.keys(job.step.extra ?? {}).filter((n) => n.endsWith('.go') && n !== 'checks.go' && !Object.values(settings.swap ?? {}).includes(n))],
    library: built.library,
  });

  const checkMs = Math.min(Math.max(Number(settings.checkMs) || CHECK_MS, 500), 30_000);
  const lines = [];
  const logs = [];
  const output = built.output;
  let race = null;
  let stopped = 0;
  const report = (index, label, r) => {
    logs[index] = [...r.logs, ...plainStderr(r.stderr)];
    const end = r.end;
    const found = end?.race ? raceReport(r.stderr, files) : null;
    race ??= found;
    if (end?.ok) {
      lines[index] = line(slug(label, index), label, true, end.info ? { info: end.info } : {});
      return;
    }
    let message = end?.message;
    if (end?.race) {
      const race = found?.message ?? 'The race detector found a data race.';
      message = /^The race detector found/.test(message) ? (found?.message ?? message) : `${message}\n${race}`;
    }
    if (!end) message = r.timedOut ? `Stopped after ${checkMs / 1000} seconds: the program did not answer any more.` : crashMessage(r.stderr, r.code, files);
    if (end?.stopped || r.timedOut) stopped++;
    lines[index] = line(slug(label, index), label, false, {
      message,
      ...(end?.expected !== undefined ? { expected: end.expected } : {}),
      ...(end?.got !== undefined ? { got: end.got } : {}),
    });
  };

  const first = await runCheck(built, job, 0, checkMs);
  if (first.error) return failed('start', 'Your program starts', `The program did not start: ${first.error}. Did the virus scanner stop it?`);
  if (!first.plan)
    // Before the first check: a package variable's initial value or an init function.
    return { checks: [line('starts', 'Your program starts', false, { message: crashMessage(first.stderr, first.code, files) })], output };
  const labels = first.plan;
  if (!labels.length) return failed('checks', 'The checks run', 'This step has no checks.');
  report(0, labels[0], first);
  let next = 1;
  await Promise.all(
    [0, 1].map(async () => {
      while (next < labels.length) {
        const i = next++;
        if (stopped >= MAX_STOPPED)
          lines[i] = line(slug(labels[i], i), labels[i], false, { message: 'Not run: too many checks before this one had to be stopped.' });
        else report(i, labels[i], await runCheck(built, job, i, checkMs));
      }
    }),
  );

  const findings = (await Promise.race([vetting, new Promise((r) => setTimeout(() => r([]), settings.vet ? 25_000 : VET_WAIT_MS))]))
    .map((f) => ({ ...f, file: files.find((x) => f.file === x.name || f.file.endsWith(`/${x.name}`))?.name }))
    .filter((f) => f.file && !(f.file in (settings.swap ?? {})));
  const finding = (f) => `${f.message} (${f.analyzer}; ${at(files, f.file, f.line)})`;
  if (settings.vet)
    lines.push(line('vet', 'go vet finds nothing', findings.length === 0, findings.length ? { message: findings.slice(0, 4).map(finding).join('\n') } : {}));
  else if (findings.length) output.push({ type: 'text', tone: 'info', text: `go vet: ${findings.slice(0, 5).map(finding).join('\n')}` });

  const all = logs.flat();
  if (all.length) output.push({ type: 'logs', lines: all.slice(0, 200) });
  if (race) output.push({ type: 'text', tone: 'info', text: `The race detector's report:\n${race.text.slice(0, 2500)}` });
  return { checks: lines, output, ...(stopped ? { stopped: true } : {}) };
}
