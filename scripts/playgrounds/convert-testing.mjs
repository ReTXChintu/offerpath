#!/usr/bin/env node
// Converts the Testing playground (interview-lab/playgrounds/testing) into
// the plugin at plugins/testing. Run it again after editing the playground:
//
//   node scripts/playgrounds/convert-testing.mjs [path/to/playgrounds/testing]
//
// Each `group` becomes a lesson and each lesson folder a step. The learner's
// buffer is the test file (starter.test.ts → starter.ts); TDD and refactor
// steps add their editable source files after `// ==== file: src/x.ts ====`
// lines. meta.js becomes the step's meta.json: the rules (regexes as
// `{ pattern, flags }`), the code under test, the hidden reference and the
// mutants, which the harness (scripts/playgrounds/testing-harness/) plants
// one by one: the learner's tests must fail on each. Code steps use
// `check: lib`: the harness decides.
/* eslint-disable no-console -- a command-line script */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  REPO,
  WORKSPACE,
  hintsBlock,
  lessonFile,
  pad,
  slug,
  splitGroup,
  writePlugin,
} from './shared.mjs';

const source = process.argv[2] ?? join(WORKSPACE, 'interview-lab', 'playgrounds', 'testing');
const target = join(REPO, 'plugins', 'testing');
const here = join(REPO, 'scripts', 'playgrounds');
const read = (p) => readFileSync(join(source, p), 'utf8').replace(/\r\n/g, '\n');
const readIf = (p) => (existsSync(join(source, p)) ? read(p) : '');

function listFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, base));
    else out.push(relative(base, full).split('\\').join('/'));
  }
  return out.sort();
}

function splitMarkdown(md) {
  const parts = { concept: '', interview: '', task: '', hint: '' };
  let current = 'concept';
  for (const line of md.split('\n')) {
    const m = line.match(/^<!--\s*(interview|task|hint)\s*-->\s*$/);
    if (m) {
      current = m[1];
      continue;
    }
    parts[current] += line + '\n';
  }
  return parts;
}

const fence = (file, text) => {
  const lang = /\.tsx?$/.test(file) ? (file.endsWith('x') ? 'tsx' : 'ts') : '';
  return `\`${file}\`\n\n\`\`\`${lang}\n${text.trimEnd()}\n\`\`\``;
};
const regex = (rules = []) =>
  rules.map((r) => ({ pattern: r.pattern.source, flags: r.pattern.flags, message: r.message }));

const ids = readdirSync(join(source, 'lessons'))
  .filter((d) => /^\d\d-/.test(d))
  .sort();
const old = [];
for (const id of ids) {
  const dir = join(source, 'lessons', id);
  const meta = (await import(pathToFileURL(join(dir, 'meta.js')).href)).default;
  const md = splitMarkdown(readIf(`lessons/${id}/lesson.md`));
  const srcFiles = listFiles(join(dir, 'src')).map((f) => 'src/' + f);
  const sources = Object.fromEntries(srcFiles.map((f) => [f, read(`lessons/${id}/${f}`)]));
  const editable = meta.editable ?? [];
  const testFile = meta.testFile ?? 'my.test.ts';
  const ext = testFile.endsWith('.tsx') ? 'tsx' : 'ts';
  const examples = Object.fromEntries(
    (meta.examples ?? listFiles(join(dir, 'example'))).map((f) => [
      f,
      read(`lessons/${id}/example/${f}`),
    ]),
  );
  old.push({
    id: id.slice(3),
    number: Number(id.slice(0, 2)),
    title: meta.title,
    group: meta.group,
    kind: meta.kind ?? 'exercise',
    md,
    testFile,
    ext,
    editable,
    sources,
    examples,
    reference: Object.fromEntries(editable.map((f) => [f, read(`lessons/${id}/reference/${f}`)])),
    starter: readIf(`lessons/${id}/starter.test.${ext}`),
    solution: readIf(`lessons/${id}/solution.test.${ext}`),
    meta: {
      testFile,
      env: meta.env ?? 'node',
      coverage: !!meta.coverage,
      requires: regex(meta.requires),
      forbids: regex(meta.forbids),
      sourceRequires: regex(meta.sourceRequires),
      sourceForbids: regex(meta.sourceForbids),
      mutants: meta.mutants ?? [],
      editable,
      sources,
      reference: Object.fromEntries(editable.map((f) => [f, read(`lessons/${id}/reference/${f}`)])),
    },
  });
}

const groups = new Map();
for (const l of old) {
  if (!groups.has(l.group)) groups.set(l.group, []);
  groups.get(l.group).push(l);
}

/** The buffer: the test file, then each editable source after its marker line. */
const buffer = (test, extra) =>
  [
    test.trimEnd(),
    ...Object.entries(extra).map(([f, t]) => `// ==== file: ${f} ====\n${t.trimEnd()}`),
  ].join('\n\n') + '\n';

const WEIGHT = {
  foundations: 3,
  'async-and-test-doubles': 3,
  'time-http-apis-and-databases': 3,
  react: 2,
};
const files = {};
for (const [group, lessons] of groups) {
  const { order, title } = splitGroup(group);
  const lessonId = slug(title);
  const dir = `lessons/${pad(order)}-${lessonId}`;
  const steps = lessons.map((l, i) => {
    const isCode = l.kind !== 'read' && Boolean(l.starter && l.solution);
    const stepDir = `${dir}/steps/${pad(i + 1)}-${l.id}`;
    let concept = l.md.concept;
    if (Object.keys(l.examples).length)
      concept +=
        '\n\n### The example files\n\n' +
        Object.entries(l.examples)
          .map(([f, t]) => fence(f, t))
          .join('\n\n');
    let task = l.md.task;
    if (isCode) {
      const shown = Object.entries(l.sources).filter(([f]) => !l.editable.includes(f));
      if (shown.length)
        task += '\n\n### The code under test\n\n' + shown.map(([f, t]) => fence(f, t)).join('\n\n');
      if (l.editable.length)
        task += `\n\nYou edit the tests **and** ${l.editable.map((f) => `\`${f}\``).join(', ')}: in the editor each file starts after its \`// ==== file: … ====\` line.`;
      if (l.meta.mutants.length)
        task += `\n\nThe check also runs your tests against ${l.meta.mutants.length} hidden buggy versions of the code. Each one must make at least one test fail.`;
      const starterExtra = Object.fromEntries(l.editable.map((f) => [f, l.sources[f] ?? '']));
      files[`${stepDir}/starter.${l.ext}`] = buffer(l.starter, starterExtra);
      files[`${stepDir}/solution.${l.ext}`] = buffer(l.solution, l.reference);
      files[`${stepDir}/meta.json`] = JSON.stringify(l.meta, null, 2);
    }
    return {
      id: l.id,
      meta: {
        title: l.title,
        kind: isCode ? 'code' : 'read',
        lang: isCode ? (l.ext === 'tsx' ? 'tsx' : 'typescript') : undefined,
        check: isCode ? 'lib' : undefined,
        minutes: isCode ? (lessonId.startsWith('final') ? 20 : 8) : 5,
      },
      sections: {
        concept,
        interview: l.md.interview,
        task: isCode ? task : undefined,
        hints: l.md.hint.trim() ? hintsBlock([l.md.hint.trim()]) : undefined,
      },
    };
  });
  files[`${dir}/lesson.md`] = lessonFile({
    meta: {
      id: lessonId,
      title,
      order,
      minutes: steps.reduce((n, s) => n + s.meta.minutes, 0),
      interviewWeight: WEIGHT[lessonId] ?? 2,
      topics: ['testing', 'vitest', 'unit testing'],
      project: /final/i.test(title) ? true : undefined,
    },
    steps,
  });
}

files['questions.md'] = read('interview-questions.md');
files['plugin.json'] = JSON.stringify(
  {
    id: 'testing',
    version: '1.0.0',
    format: 1,
    title: 'Testing with Vitest',
    summary:
      'Write tests that catch real bugs: Vitest, mocks, fake timers, Supertest, React Testing Library, TDD. Hidden buggy versions check your tests.',
    topics: [
      'testing',
      'unit testing',
      'vitest',
      'jest',
      'supertest',
      'react testing library',
      'tdd',
      'integration testing',
    ],
    runtime: {
      kind: 'node',
      engine: 'node22+vitest@3',
      harness: 'harness/index.mjs',
      node: 22,
      deps: '1.0.0',
      timeoutMs: 120000,
      memoryMb: 512,
    },
    offline: false,
    phone: 'read-and-predict',
    project: 'an interview round',
    dependsOn: [],
    recommends: ['rest'],
    lessons: 'lessons/',
    questions: 'questions.md',
    license: 'personal',
    source: 'interview-lab/playgrounds/testing',
  },
  null,
  2,
);

writePlugin(target, files);

rmSync(join(target, 'harness'), { recursive: true, force: true });
mkdirSync(join(target, 'harness'), { recursive: true });
cpSync(join(here, 'testing-harness', 'index.mjs'), join(target, 'harness', 'index.mjs'));
cpSync(join(source, 'lib', 'setup-dom.js'), join(target, 'harness', 'setup-dom.js'));

const pkg = JSON.parse(read('package.json'));
const keep = [
  '@testing-library/dom',
  '@testing-library/jest-dom',
  '@testing-library/react',
  '@testing-library/user-event',
  '@vitest/coverage-v8',
  'express',
  'jsdom',
  'react',
  'react-dom',
  'sql.js',
  'supertest',
  'vitest',
];
writePlugin(
  target,
  {
    'deps/package.json': JSON.stringify(
      {
        name: 'offerpath-plugin-testing-deps',
        version: '1.0.0',
        private: true,
        description: "The Testing plugin's dependency pack (scripts/playgrounds/build-packs.mjs).",
        type: 'module',
        dependencies: Object.fromEntries(keep.map((k) => [k, pkg.dependencies[k]])),
      },
      null,
      2,
    ),
  },
  { clean: false },
);
const code = old.filter((l) => l.kind !== 'read').length;
console.log(`plugins/testing: ${groups.size} lessons, ${old.length} steps (${code} with code).`);
