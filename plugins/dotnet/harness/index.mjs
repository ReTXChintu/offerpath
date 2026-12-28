// The .NET plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// The C# itself runs in the plugin's long-running runner (harness/services.mjs,
// started once per helper); this file turns a step into a runner job, sends it
// over the services' local HTTP port, and turns the answer into check lines.
//
// A step's files (all `check: lib`):
//   starter.cs / solution.cs   the learner's file, compiled as Program.cs
//   checks.cs                  hidden checks: `namespace LabChecks; public class Checks`
//                              with `[Check("label")]` methods using `Expect.*`,
//                              `LabCode.StartApp()` (the learner's Program.cs on an
//                              in-memory TestServer) and `LabCode.Type(name)`
//   given.cs (any other *.cs)  code compiled with the learner's (code under test)
//   mutants.json               test-writing steps: the learner's tests must pass on
//                              the given code and fail on each mutant
//                              `[{ id, file?, find, replace, message }]`
//   rules.json                 `[{ pattern, label, message }]`: the code (without
//                              comments) must match each regex
//   appsettings.json           a content file next to the learner's app
//   runner.json                `{ environment?, checkMs? }`
import { NEEDS_SDK } from './services.mjs';

const FILE = 'Program.cs';
let ready = null;

async function call(services, path, body, timeoutMs) {
  if (!services?.port) throw new Error('The .NET runner service is not running.');
  const res = await fetch(`http://127.0.0.1:${services.port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-offerpath-token': services.token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`The .NET runner service answered ${res.status}.`);
  return res.json();
}

/** Waits for the runner to be warm, before the run's time limit starts. */
export async function prepare(job) {
  ready = await call(job.services, '/ready', {}, 150_000);
}

const line = (id, label, ok, extra = {}) => ({ id, label, ok, ...extra });
const one = (id, label, message, extra = {}) => ({
  checks: [line(id, label, false, { message })],
  output: [{ type: 'text', tone: 'error', text: message }],
  ...extra,
});

/** "Program.cs line 12" → "your code, line 12". */
const yours = (text) =>
  String(text ?? '')
    .replace(/Program\.cs line (\d+)/g, 'your code, line $1')
    .replace(/\(your code, line (\d+) \(top-level code\)\)/g, '(your code, line $1)');

/** Comments and strings out, so a rule looks at code only. */
const codeOnly = (code) =>
  code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, '')
    .replace(/@?\$?"(?:[^"\\\n]|\\.)*"/g, '""');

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

/** The runner job for this step and this code. */
export function buildJob(step, code) {
  const extra = step.extra ?? {};
  const files = { [FILE]: code };
  const sources = {};
  let checks = {};
  for (const [name, text] of Object.entries(extra)) {
    if (name === 'checks.cs') checks = { 'Checks.cs': text };
    else if (name.endsWith('.cs')) sources[name] = text;
    else if (/^appsettings(\.\w+)?\.json$/.test(name)) files[name] = text;
  }
  const settings = parseJson(extra['runner.json'], 'runner.json') ?? {};
  const mutants = parseJson(extra['mutants.json'], 'mutants.json');
  const job = {
    action: 'check',
    kind: mutants ? 'tests' : 'code',
    files,
    checks,
    sources,
    environment: settings.environment,
    timeoutMs: settings.checkMs ?? 5000,
  };
  if (mutants) {
    job.mutants = mutants.map((m) => {
      const file = m.file ?? Object.keys(sources)[0];
      const original = sources[file];
      if (original === undefined) throw new Error(`Mutant ${m.id}: the step has no ${file}.`);
      if (!original.includes(m.find))
        throw new Error(`Mutant ${m.id}: "${m.find}" is not in ${file}.`);
      return {
        id: m.id,
        message: m.message,
        sources: { ...sources, [file]: original.replace(m.find, m.replace) },
      };
    });
  }
  return job;
}

function compileLines(r) {
  const out = [];
  for (const [i, e] of (r.compileErrors ?? []).slice(0, 6).entries()) {
    const where = e.file === FILE ? `your code, line ${e.line}` : `${e.file}, line ${e.line}`;
    out.push(
      line(`compile-${i + 1}`, 'Your code compiles', false, {
        message: `${e.id}: ${e.message} (${where})`,
      }),
    );
  }
  if (!out.length && r.error)
    out.push(line('fits', 'Your code fits the checks', false, { message: yours(r.error) }));
  return out;
}

function outputOf(r) {
  const output = [];
  const text = (r?.output ?? r?.main?.output ?? '').trimEnd();
  if (text) output.push({ type: 'logs', lines: text.split('\n').slice(-200) });
  const warnings = (r?.warnings ?? []).filter((w) => w.file === FILE).slice(0, 3);
  if (warnings.length)
    output.push({
      type: 'text',
      tone: 'info',
      text: warnings.map((w) => `Warning ${w.id} (line ${w.line}): ${w.message}`).join('\n'),
    });
  return output;
}

function checkLines(r) {
  return (r.checks ?? []).map((c, i) =>
    line(slug(c.name, i), c.name, c.ok === true, {
      ...(c.ok ? {} : { message: yours(c.message) }),
      ...(c.expected !== undefined && c.expected !== null && !c.ok ? { expected: c.expected } : {}),
      ...(c.got !== undefined && c.got !== null && !c.ok ? { got: c.got } : {}),
    }),
  );
}

function testLines(r, job) {
  const main = r.main ?? { tests: [] };
  const out = [];
  const failed = (main.tests ?? []).filter((t) => t.status === 'failed');
  if (!main.total)
    out.push(
      line('tests', 'Your tests run', false, {
        message:
          'No tests found. Mark each test method with [Fact] or [Theory] (or [Test] for NUnit) and make it public.',
      }),
    );
  else if (failed.length)
    for (const [i, t] of failed.slice(0, 5).entries())
      out.push(
        line(`test-${i + 1}`, `${t.name} passes on the correct code`, false, {
          message: `${yours(t.error)}\nThe code under test is right here, so this test expects the wrong thing.`,
        }),
      );
  else out.push(line('tests', `Your ${main.passed} tests pass on the correct code`, true));
  const byId = new Map((r.mutants ?? []).map((m) => [m.id, m]));
  for (const m of job.mutants) {
    const got = byId.get(m.id);
    out.push(
      line(`mutant-${m.id}`, `Catches the bug: ${m.message}`, got?.killed === true, {
        ...(got?.killed
          ? {}
          : {
              message: got
                ? 'Every test still passes with this bug. Add a test that would fail because of it.'
                : 'Not tried yet: first make your tests pass on the correct code.',
            }),
      }),
    );
  }
  return out;
}

function ruleLines(step, code) {
  const rules = parseJson(step.extra?.['rules.json'], 'rules.json') ?? [];
  const plain = codeOnly(code);
  return rules.map((rule, i) => {
    const ok = new RegExp(rule.pattern, rule.flags ?? 'm').test(plain);
    return line(`rule-${i + 1}`, rule.label, ok, ok ? {} : { message: rule.message });
  });
}

export async function check(job) {
  const { step, code } = job;
  if (!ready) {
    try {
      await prepare(job);
    } catch (e) {
      return one('runner', 'The .NET runner starts', String(e?.message ?? e));
    }
  }
  if (!ready.ok)
    return one(
      ready.error === 'no-dotnet' ? 'dotnet' : 'runner',
      ready.error === 'no-dotnet' ? 'The .NET 8 SDK is installed' : 'The .NET runner starts',
      ready.error === 'no-dotnet' ? NEEDS_SDK : ready.message,
    );
  const runnerJob = buildJob(step, code);
  const answer = await call(job.services, '/run', { job: runnerJob }, 90_000);
  if (answer.error === 'no-dotnet') return one('dotnet', 'The .NET 8 SDK is installed', NEEDS_SDK);
  if (answer.error) return one('runner', 'The .NET runner starts', answer.message);
  if (answer.stopped)
    return one('stopped', 'Your code finishes in time', answer.stopped, { stopped: true });
  if (answer.crashed) return one('crash', 'Your code runs', answer.crashed);
  const r = answer.result ?? {};
  const rules = ruleLines(step, code);
  const compile = compileLines(r);
  if (compile.length) return { checks: [...compile, ...rules], output: outputOf(r) };
  if (r.error && !r.checks && !r.main)
    return {
      checks: [line('runs', 'Your code runs', false, { message: yours(r.error) }), ...rules],
      output: outputOf(r),
    };
  const lines = runnerJob.kind === 'tests' ? testLines(r, runnerJob) : checkLines(r);
  if (!lines.length)
    lines.push(line('checks', 'The checks run', false, { message: 'No checks ran.' }));
  const stopped = lines.some((l) => /^Stopped after/.test(l.message ?? ''));
  return {
    checks: [...lines, ...rules],
    output: outputOf(r),
    ...(stopped ? { stopped: true } : {}),
  };
}
