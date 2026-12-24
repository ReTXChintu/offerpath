// The Testing plugin's check harness, run by Offerpath's Node helper in a
// child process per check (docs/learn.md). Ported from the playground's
// lib/runner.js. The learner writes tests; a check runs them with Vitest
// against the correct code (they must pass) and against 2–4 hidden buggy
// versions of it, the "mutants" (each must make a test fail).
//
// The step's `meta.json` (written by convert-testing.mjs from meta.js) holds
// the test file name, the environment, the rules, the code under test and the
// mutants. A step whose code has editable source files puts them in the same
// buffer after a line `// ==== file: src/name.ts ====`.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// The learner's own run goes first, alone: on a cold machine the first jsdom run takes
// tens of seconds, and six of them at once can stall. Then the hidden versions run
// side by side, warm. Both limits together fit in the plugin's 120 s.
const FIRST_RUN_TIMEOUT_MS = 70_000;
const RUN_TIMEOUT_MS = 40_000;
const MAX_PARALLEL = 6;
export const FILE_MARK = /^\/\/ ==== file: (.+?) ====\s*$/;

let active = 0;
const waiting = [];
async function withSlot(fn) {
  if (active >= MAX_PARALLEL) await new Promise((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const stripAnsi = (s) => String(s || '').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');

export function stripComments(code) {
  return String(code || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/** The editor's buffer as files: the test file, then any `// ==== file: … ====` parts. */
export function splitBuffer(code, testFile) {
  const files = { [testFile]: '' };
  let current = testFile;
  for (const line of String(code).split('\n')) {
    const m = FILE_MARK.exec(line);
    if (m) {
      current = m[1].trim();
      files[current] = '';
      continue;
    }
    files[current] += line + '\n';
  }
  return files;
}

function writeFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
}

function configFor(lesson, { coverage, setupDom }) {
  const test = {
    environment: lesson.env === 'jsdom' ? 'jsdom' : 'node',
    include: ['*.test.ts', '*.test.tsx'],
    setupFiles: lesson.env === 'jsdom' ? [setupDom] : [],
    testTimeout: 5000,
    hookTimeout: 5000,
    pool: 'threads',
    poolOptions: { threads: { singleThread: true } },
    watch: false,
    reporters: [['json', { outputFile: 'result.json' }]],
  };
  if (coverage) {
    test.coverage = {
      enabled: true,
      provider: 'v8',
      include: ['src/**'],
      reporter: ['text'],
      reportsDirectory: 'coverage',
    };
  }
  return `export default ${JSON.stringify({ cacheDir: '.vite', esbuild: { jsx: 'automatic' }, test }, null, 2)};\n`;
}

function hidePaths(result, dir) {
  const fwd = dir.split(path.sep).join('/');
  const prefixes = [`file:///${fwd}/`, `${dir}${path.sep}`, `${fwd}/`];
  const clean = (s) =>
    typeof s === 'string' ? prefixes.reduce((acc, p) => acc.split(p).join(''), s) : s;
  result.fileError = clean(result.fileError);
  result.output = clean(result.output);
  const dropFrameworkFrames = (s) =>
    s
      .split('\n')
      .filter((l) => !/^\s+at .*node_modules/.test(l))
      .join('\n');
  for (const t of result.tests) t.error = dropFrameworkFrames(clean(t.error));
  return result;
}

function parseResult(dir, exitCode, output, timedOut, timeoutMs) {
  const base = {
    exitCode,
    timedOut,
    passed: 0,
    failed: 0,
    total: 0,
    tests: [],
    fileError: '',
    output: '',
  };
  let json = null;
  try {
    json = JSON.parse(readFileSync(path.join(dir, 'result.json'), 'utf8'));
  } catch {
    // no JSON: Vitest crashed before reporting
  }
  if (json) {
    for (const file of json.testResults || []) {
      if (file.status === 'failed' && (!file.assertionResults || !file.assertionResults.length))
        base.fileError += stripAnsi(file.message || 'The test file failed to load.') + '\n';
      for (const t of file.assertionResults || []) {
        base.tests.push({
          name: [...(t.ancestorTitles || []), t.title].join(' › '),
          status: t.status,
          error: stripAnsi((t.failureMessages || []).join('\n')).slice(0, 4000),
        });
      }
    }
    base.passed = base.tests.filter((t) => t.status === 'passed').length;
    base.failed = base.tests.filter((t) => t.status === 'failed').length;
    base.total = base.tests.length;
  }
  base.output = output
    .split(/\r?\n/)
    .filter((l) => !/^\s*JSON report written to/.test(l))
    .join('\n')
    .trim()
    .slice(0, 6000);
  if (timedOut)
    base.fileError += `Stopped after ${timeoutMs / 1000} seconds. Is something waiting forever (a real timer, a promise that never resolves)?\n`;
  if (!json && !timedOut && !base.fileError)
    base.fileError = 'Vitest did not produce a result. See the console output below.';
  base.ok = exitCode === 0 && !timedOut && base.failed === 0 && base.passed > 0 && !base.fileError;
  return base;
}

let counter = 0;
function runVitest(lesson, files, ctx, { coverage = false, timeoutMs = RUN_TIMEOUT_MS } = {}) {
  return withSlot(
    () =>
      new Promise((resolve) => {
        const dir = path.join(ctx.workDir, `v${++counter}`);
        mkdirSync(dir, { recursive: true });
        writeFiles(dir, lesson.sources);
        writeFiles(dir, files);
        writeFileSync(
          path.join(dir, 'vitest.config.mjs'),
          configFor(lesson, { coverage, setupDom: ctx.setupDom }),
        );
        let output = '';
        const child = spawn(
          process.execPath,
          ['--max-old-space-size=512', ctx.vitest, 'run', '--config', 'vitest.config.mjs'],
          {
            cwd: dir,
            env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', CI: '', VITEST_MODE: '' },
            windowsHide: true,
          },
        );
        child.stdout.on('data', (d) => (output += d));
        child.stderr.on('data', (d) => (output += d));
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          child.kill();
        }, timeoutMs);
        child.on('close', (code) => {
          clearTimeout(timer);
          const result = hidePaths(
            parseResult(dir, code, stripAnsi(output), timedOut, timeoutMs),
            dir,
          );
          if (coverage) {
            result.coverageText = stripAnsi(output)
              .split(/\r?\n/)
              .filter((l) => /\|/.test(l))
              .join('\n');
          }
          rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
          resolve(result);
        });
      }),
  );
}

function applyMutant(sources, mutant) {
  const original = sources[mutant.file];
  if (original == null) throw new Error(`Mutant ${mutant.id}: file ${mutant.file} not found`);
  const first = original.indexOf(mutant.find);
  if (first === -1) throw new Error(`Mutant ${mutant.id}: text not found in ${mutant.file}`);
  if (original.indexOf(mutant.find, first + 1) !== -1)
    throw new Error(`Mutant ${mutant.id}: text found more than once in ${mutant.file}`);
  return { ...sources, [mutant.file]: original.replace(mutant.find, () => mutant.replace) };
}

const re = (r) => new RegExp(r.pattern, r.flags ?? '');

function checkRules(lesson, files) {
  const test = stripComments(files[lesson.testFile] || '');
  const src = stripComments(lesson.editable.map((f) => files[f] || '').join('\n'));
  const rules = [];
  for (const r of lesson.requires) rules.push({ message: r.message, ok: re(r).test(test) });
  for (const r of lesson.forbids) rules.push({ message: r.message, ok: !re(r).test(test) });
  for (const r of lesson.sourceRequires) rules.push({ message: r.message, ok: re(r).test(src) });
  for (const r of lesson.sourceForbids) rules.push({ message: r.message, ok: !re(r).test(src) });
  return rules;
}

function lessonOf(step) {
  const meta = JSON.parse(step.extra?.['meta.json'] ?? '{}');
  return {
    testFile: meta.testFile ?? 'my.test.ts',
    env: meta.env ?? 'node',
    coverage: !!meta.coverage,
    requires: meta.requires ?? [],
    forbids: meta.forbids ?? [],
    sourceRequires: meta.sourceRequires ?? [],
    sourceForbids: meta.sourceForbids ?? [],
    mutants: meta.mutants ?? [],
    editable: meta.editable ?? [],
    sources: meta.sources ?? {},
    reference: meta.reference ?? {},
  };
}

const firstLines = (s, n = 8) => String(s).split('\n').slice(0, n).join('\n');

/** Runs the learner's tests on the correct code and on every mutant. */
export async function check({ step, code, root, workDir }) {
  const lesson = lessonOf(step);
  const ctx = {
    workDir,
    vitest: path.join(root, 'node_modules', 'vitest', 'vitest.mjs'),
    setupDom: path
      .join(process.env.OFFERPATH_PLUGIN_CONTENT, 'harness', 'setup-dom.js')
      .split(path.sep)
      .join('/'),
  };
  const files = splitBuffer(code, lesson.testFile);
  const learner = { [lesson.testFile]: files[lesson.testFile] ?? '' };
  for (const f of lesson.editable) learner[f] = files[f] ?? lesson.sources[f] ?? '';
  const testOnly = { [lesson.testFile]: learner[lesson.testFile] };
  const rules = checkRules(lesson, learner);
  const correct = { ...lesson.sources, ...lesson.reference };

  const main = await runVitest(lesson, learner, ctx, {
    coverage: lesson.coverage,
    timeoutMs: FIRST_RUN_TIMEOUT_MS,
  });
  const jobs = [
    lesson.editable.length
      ? runVitest(lesson, { ...lesson.reference, ...testOnly }, ctx)
      : Promise.resolve(null),
  ];
  const mutantErrors = [];
  for (const m of lesson.mutants) {
    try {
      jobs.push(runVitest(lesson, { ...applyMutant(correct, m), ...testOnly }, ctx));
    } catch (e) {
      mutantErrors.push(e.message);
      jobs.push(Promise.resolve(null));
    }
  }
  const [reference, ...mutantRuns] = await Promise.all(jobs);

  const checks = [];
  rules.forEach((r, i) =>
    checks.push({
      id: `rule-${i + 1}`,
      label: r.message,
      ok: r.ok,
      ...(r.ok ? {} : { message: `Not yet: ${r.message}.` }),
    }),
  );
  const failedTests = main.tests.filter((t) => t.status === 'failed');
  checks.push({
    id: 'passes',
    label: lesson.editable.length
      ? 'Your tests pass on your code'
      : 'Your tests pass on the correct code',
    ok: main.ok,
    ...(main.ok
      ? { info: `${main.passed} test${main.passed === 1 ? '' : 's'} passed` }
      : {
          message:
            failedTests.map((t) => `✗ ${t.name}\n${firstLines(t.error)}`).join('\n\n') ||
            main.fileError ||
            (main.total === 0 ? 'No tests ran. Write at least one it(...) or test(...).' : '') ||
            main.output.slice(0, 1500),
        }),
  });
  if (reference) {
    checks.push({
      id: 'reference',
      label: 'Your tests pass on the hidden correct version',
      ok: reference.ok,
      ...(reference.ok
        ? {}
        : {
            message:
              reference.tests
                .filter((t) => t.status === 'failed')
                .map((t) => `✗ ${t.name}`)
                .join('\n') ||
              reference.fileError ||
              reference.output.slice(0, 1500),
          }),
    });
  }
  lesson.mutants.forEach((m, i) => {
    const r = mutantRuns[i];
    const killed = r ? !r.ok : false;
    checks.push({
      id: `mutant-${m.id}`,
      label: `Catches the bug: ${m.message}`,
      ok: killed,
      ...(killed
        ? {
            info: `Failed: ${r.tests
              .filter((t) => t.status === 'failed')
              .map((t) => t.name)
              .slice(0, 3)
              .join(', ')}`,
          }
        : {
            message: r
              ? `Every test still passed when ${m.message}. Add a test that would fail then.`
              : `This bug could not be planted (${mutantErrors.find((e) => e.includes(m.id)) ?? 'unknown'}).`,
          }),
    });
  });

  const output = [];
  const lines = main.tests.map(
    (t) => `${t.status === 'passed' ? '✓' : t.status === 'failed' ? '✗' : '·'} ${t.name}`,
  );
  if (lines.length) output.push({ type: 'logs', lines });
  if (main.coverageText) output.push({ type: 'text', tone: 'info', text: main.coverageText });
  if (!main.ok && main.output)
    output.push({ type: 'logs', lines: main.output.split('\n').slice(-60) });
  return { checks, output };
}
