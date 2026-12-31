// The Java plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// The Java itself runs in the plugin's long-running runner (harness/services.mjs,
// started once per helper); this file turns a step into a runner job, sends it
// over the service's local HTTP port, and turns the answer into check lines.
//
// A step's files (all `check: lib`):
//   starter.java / solution.java   the learner's file, compiled as Main.java
//   checks.java                    hidden checks: `class Checks` with `@Check("label")`
//                                  methods, run in the order they are written, with
//                                  lab.Expect, lab.Out, lab.Spring and lab.Sql
//   given.java (any other *.java)  code compiled with the learner's (code under test)
//   mutants.json                   test-writing steps (no checks.java): the learner's JUnit
//                                  tests must pass on the given code and fail on each planted
//                                  bug `[{ id, file?, find, replace, message }]`
//   rules.json                     `[{ pattern, label, message }]`: the code (without
//                                  comments and strings) must match each regex
//   application*.properties        on the class path of a Spring step
//   runner.json                    `{ spring?: ["web", "jpa", "security", "actuator"], checkMs? }`:
//                                  with `spring` it is a Spring Boot step with those starters
const FILE = 'Main.java';
let ready = null;

async function call(services, path, body, timeoutMs) {
  if (!services?.port) throw new Error('The Java runner service is not running.');
  const res = await fetch(`http://127.0.0.1:${services.port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-offerpath-token': services.token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`The Java runner service answered ${res.status}.`);
  return res.json();
}

const settingsOf = (step) => parseJson(step.extra?.['runner.json'], 'runner.json') ?? {};

/** The app gives a run 60 s to get ready; the first Spring start on a busy computer can take that long. */
const READY_LIMIT_MS = 50_000;
export const STILL_STARTING =
  'Spring Boot is still starting. The first time after opening Learn takes a while, longest right after the install and on a busy computer. It goes on in the background: wait a moment and press Check again.';

/** Waits for Java (and for a Spring step, for Spring) to be warm, before the run's time limit starts. */
export async function prepare(job, limitMs = READY_LIMIT_MS) {
  try {
    ready = await call(job.services, '/ready', { spring: !!settingsOf(job.step).spring }, limitMs);
  } catch (e) {
    if (e?.name !== 'TimeoutError') throw e;
    ready = { ok: false, starting: true, message: STILL_STARTING };
  }
}

const line = (id, label, ok, extra = {}) => ({ id, label, ok, ...extra });
const one = (id, label, message, extra = {}) => ({
  checks: [line(id, label, false, { message })],
  output: [{ type: 'text', tone: 'error', text: message }],
  ...extra,
});

/** Comments and strings out, so a rule looks at code only. */
const codeOnly = (code) =>
  code
    .replace(/"""[\s\S]*?"""/g, '""')
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, '');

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

const PACKAGE = /^\s*package\s+([\w.]+)\s*;/m;

/** The runner job for this step and this code. */
export function buildJob(step, code) {
  const extra = step.extra ?? {};
  const given = {};
  const resources = {};
  let checks = null;
  for (const [name, text] of Object.entries(extra)) {
    if (name === 'checks.java') checks = text;
    else if (name.endsWith('.java')) given[name] = text;
    else if (/^application(-\w+)?\.(properties|ya?ml)$/.test(name)) resources[name] = text;
  }
  const settings = settingsOf(step);
  // The checks live in the learner's package. If the learner took the package line out, put it back on line 1.
  const pack = PACKAGE.exec(checks ?? Object.values(given)[0] ?? '')?.[1];
  const main = pack && !PACKAGE.test(codeOnly(code)) ? `package ${pack}; ${code}` : code;
  const mutants = parseJson(extra['mutants.json'], 'mutants.json') ?? [];
  if (!checks && !mutants.length) throw new Error('The step has neither checks.java nor mutants.json.');
  return {
    action: 'check',
    main,
    given,
    checks,
    resources,
    spring: settings.spring ?? null,
    // All of the learner's tests together count as one check.
    checkMs: settings.checkMs ?? (settings.spring ? 20_000 : checks ? 5000 : 10_000),
    mutants: mutants.map((m) => {
      const file = m.file ?? Object.keys(given)[0];
      const original = given[file];
      if (original === undefined) throw new Error(`Planted bug ${m.id}: the step has no ${file}.`);
      if (original.split(m.find).length !== 2)
        throw new Error(`Planted bug ${m.id}: "${m.find}" must be in ${file} exactly once.`);
      return { id: m.id, message: m.message, sources: { ...given, [file]: original.replace(m.find, () => m.replace) } };
    }),
  };
}

function compileLines(r) {
  const errors = r.compileErrors ?? [];
  const mine = errors.filter((e) => e.file === FILE);
  if (mine.length)
    return mine
      .slice(0, 6)
      .map((e, i) =>
        line(`compile-${i + 1}`, 'Your code compiles', false, {
          message: e.line > 0 ? `${e.message} (your code, line ${e.line})` : e.message,
        }),
      );
  if (!errors.length) return [];
  // Only the checks failed to compile: something was renamed, removed or has another type.
  const why = [...new Set(errors.map((e) => e.message))].slice(0, 5);
  return [
    line('fits', 'Your code fits the checks', false, {
      message:
        'Your code compiles, but the checks could not use it. Keep the class, method and parameter names and types from the task, and don’t make them private.\n' +
        why.map((m) => `• ${m}`).join('\n'),
    }),
  ];
}

function outputOf(r) {
  const output = [];
  const text = (r.output ?? '').trimEnd();
  if (text) output.push({ type: 'logs', lines: text.split('\n').slice(-200) });
  const warnings = (r.warnings ?? []).filter((w) => w.file === FILE).slice(0, 3);
  if (warnings.length)
    output.push({
      type: 'text',
      tone: 'info',
      text: warnings.map((w) => `Compiler warning (line ${w.line}): ${w.message}`).join('\n'),
    });
  return output;
}

const checkLines = (r) =>
  (r.checks ?? []).map((c, i) =>
    line(slug(c.name, i), c.name, c.ok === true, {
      ...(c.message && !c.ok ? { message: c.message } : {}),
      ...(typeof c.expected === 'string' && !c.ok ? { expected: c.expected } : {}),
      ...(typeof c.got === 'string' && !c.ok ? { got: c.got } : {}),
    }),
  );

function testLines(r, mutants) {
  const tests = r.tests ?? [];
  const failed = tests.filter((t) => !t.ok);
  const out = [];
  if (!tests.length)
    out.push(
      line('tests', 'Your tests run', false, {
        message: 'No tests found. Mark each test method with @Test or @ParameterizedTest.',
      }),
    );
  else if (failed.some((t) => t.name === 'Your tests finish'))
    out.push(line('finish', 'Your tests finish', false, { message: failed.at(-1).message }));
  else if (failed.length)
    for (const [i, t] of failed.slice(0, 5).entries())
      out.push(
        line(`test-${i + 1}`, `${t.name} passes on the correct code`, false, {
          message: `${t.message ?? 'It failed.'}\nThe code under test is right here, so this test expects the wrong thing.`,
        }),
      );
  else
    out.push(
      line('tests', `Your ${tests.length} ${tests.length === 1 ? 'test passes' : 'tests pass'} on the correct code`, true),
    );
  const byId = new Map((r.mutants ?? []).map((m) => [m.id, m]));
  for (const m of mutants) {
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

export async function check(job, againMs = 60_000) {
  const { step, code } = job;
  if (!ready || ready.starting) {
    try {
      await prepare(job, againMs);
    } catch (e) {
      return one('runner', 'Java starts', String(e?.message ?? e));
    }
  }
  if (!ready.ok) return one('runner', 'Java starts', ready.message);
  const runnerJob = buildJob(step, code);
  const answer = await call(job.services, '/run', { job: runnerJob }, 110_000);
  if (answer.error) return one('runner', 'Java starts', answer.message);
  if (answer.stopped) return one('stopped', 'Your code finishes in time', answer.stopped, { stopped: true });
  if (answer.crashed) return one('crash', 'Your code runs', answer.crashed);
  const r = answer.result ?? {};
  if (r.error) return one('runner', 'The checks run', r.error);
  const rules = ruleLines(step, code);
  const compile = compileLines(r);
  if (compile.length) return { checks: [...compile, ...rules], output: outputOf(r) };
  const lines = runnerJob.checks ? checkLines(r) : testLines(r, runnerJob.mutants);
  if (!lines.length) lines.push(line('checks', 'The checks run', false, { message: 'No checks ran.' }));
  return {
    checks: [...lines, ...rules],
    output: outputOf(r),
    ...((r.checks ?? []).some((c) => c.stopped) ? { stopped: true } : {}),
  };
}
