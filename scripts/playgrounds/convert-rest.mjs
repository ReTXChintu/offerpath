#!/usr/bin/env node
// Converts the REST playground (interview-lab/playgrounds/rest) into the
// plugin at plugins/rest. Run it again after editing the playground:
//
//   node scripts/playgrounds/convert-rest.mjs [path/to/playgrounds/rest]
//
// Each `group:` becomes a lesson and each lesson folder a step. Exercises
// keep their starter.js, solution.js and checks.js (`check: script`); the
// checks import the playground's assert helpers from `./assert.js`. The
// checks run in Offerpath's Node helper through harness/index.mjs (from
// scripts/playgrounds/rest-harness/), with Express, supertest, zod, jsonwebtoken
// and multer from the plugin's dependency pack (deps/package.json).
/* eslint-disable no-console -- a command-line script */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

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

const source = process.argv[2] ?? join(WORKSPACE, 'interview-lab', 'playgrounds', 'rest');
const target = join(REPO, 'plugins', 'rest');
const here = join(REPO, 'scripts', 'playgrounds');
const read = (p) => readFileSync(join(source, p), 'utf8').replace(/\r\n/g, '\n');

// The playground's parser (runner/lessons.js).
function parseLessonMd(text) {
  const meta = {};
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (fm) {
    for (const line of fm[1].split('\n')) {
      const i = line.indexOf(':');
      if (i > 0)
        meta[line.slice(0, i).trim()] = line
          .slice(i + 1)
          .trim()
          .replace(/^(["'])(.*)\1$/, '$2');
    }
    text = text.slice(fm[0].length);
  }
  const parts = text.split(/^=== *(\w+) *===\s*$/m);
  const sections = { concept: parts[0].trim() };
  for (let i = 1; i < parts.length; i += 2) sections[parts[i].toLowerCase()] = parts[i + 1].trim();
  return { meta, sections };
}

const dirs = readdirSync(join(source, 'lessons'))
  .filter((d) => /^\d+-/.test(d) && existsSync(join(source, 'lessons', d, 'lesson.md')))
  .sort();
const old = dirs.map((dir) => {
  const { meta, sections } = parseLessonMd(read(`lessons/${dir}/lesson.md`));
  const opt = (f) =>
    existsSync(join(source, 'lessons', dir, f)) ? read(`lessons/${dir}/${f}`) : null;
  return {
    id: dir.replace(/^\d+-/, ''),
    title: meta.title || dir,
    group: meta.group || 'Other',
    ...sections,
    starter: opt('starter.js'),
    solution: opt('solution.js'),
    checks: opt('checks.js'),
  };
});

const groups = new Map();
for (const l of old) {
  if (!groups.has(l.group)) groups.set(l.group, []);
  groups.get(l.group).push(l);
}

const WEIGHT = {
  'rest-basics': 3,
  'status-codes': 3,
  'express-basics': 3,
  middleware: 2,
  lists: 3,
  security: 3,
  reliability: 2,
  'more-http-features': 2,
  'big-picture': 2,
  'final-project': 3,
};
const files = {};
for (const [group, lessons] of groups) {
  const { order, title } = splitGroup(group);
  const lessonId = slug(title);
  const dir = `lessons/${pad(order)}-${lessonId}`;
  const steps = lessons.map((l, i) => {
    const isCode = Boolean(l.starter && l.checks && l.solution);
    const stepDir = `${dir}/steps/${pad(i + 1)}-${l.id}`;
    if (isCode) {
      files[`${stepDir}/starter.js`] = l.starter;
      files[`${stepDir}/solution.js`] = l.solution;
      files[`${stepDir}/checks.js`] = l.checks.replace(
        /(['"])\.\.\/\.\.\/runner\/assert\.js\1/g,
        "'./assert.js'",
      );
    }
    return {
      id: l.id,
      meta: {
        title: l.title,
        kind: isCode ? 'code' : 'read',
        lang: isCode ? 'javascript' : undefined,
        check: isCode ? 'script' : undefined,
        minutes: isCode ? (lessonId === 'final-project' ? 30 : 6) : 4,
      },
      sections: {
        concept: l.concept,
        interview: l.interview,
        task: l.task,
        hints: l.hint ? hintsBlock([l.hint]) : undefined,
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
      topics: ['rest', 'express', 'http'],
      project: lessonId === 'final-project' ? true : undefined,
    },
    steps,
  });
}

files['questions.md'] = read('questions.md');
files['plugin.json'] = JSON.stringify(
  {
    id: 'rest',
    version: '1.0.0',
    format: 1,
    title: 'REST APIs with Express',
    summary:
      'Design and build REST APIs in Express: methods, status codes, validation, errors, pagination, JWT, caching, idempotency.',
    topics: ['rest', 'rest api', 'express', 'express.js', 'node.js', 'http', 'api', 'apis', 'jwt'],
    runtime: {
      kind: 'node',
      engine: 'node22+express@4+supertest',
      harness: 'harness/index.mjs',
      node: 22,
      deps: '1.0.0',
      // Each check waits up to 1.2 s for a response; a starter with routes that never answer needs them all.
      timeoutMs: 10000,
      memoryMb: 256,
    },
    offline: false,
    phone: 'read-and-predict',
    project: 'a jobs API',
    dependsOn: [],
    recommends: ['testing'],
    lessons: 'lessons/',
    questions: 'questions.md',
    license: 'personal',
    source: 'interview-lab/playgrounds/rest',
  },
  null,
  2,
);

writePlugin(target, files);

// The harness: Offerpath's port of runner/child.js, and the playground's assert helpers.
rmSync(join(target, 'harness'), { recursive: true, force: true });
mkdirSync(join(target, 'harness'), { recursive: true });
cpSync(join(here, 'rest-harness', 'index.mjs'), join(target, 'harness', 'index.mjs'));
cpSync(join(source, 'runner', 'assert.js'), join(target, 'harness', 'assert.js'));

// The dependency pack's manifest: what the checks and the learner's code import.
const pkg = JSON.parse(read('package.json'));
const keep = ['express', 'supertest', 'zod', 'jsonwebtoken', 'multer', 'esbuild'];
writePlugin(
  target,
  {
    'deps/package.json': JSON.stringify(
      {
        name: 'offerpath-plugin-rest-deps',
        version: '1.0.0',
        private: true,
        description: "The REST plugin's dependency pack (scripts/playgrounds/build-packs.mjs).",
        type: 'module',
        dependencies: Object.fromEntries(keep.map((k) => [k, pkg.dependencies[k]])),
      },
      null,
      2,
    ),
  },
  { clean: false },
);
const code = old.filter((l) => l.starter && l.checks).length;
console.log(`plugins/rest: ${groups.size} lessons, ${old.length} steps (${code} with code).`);
