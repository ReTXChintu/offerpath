#!/usr/bin/env node
// Converts the GraphQL playground (interview-lab/playgrounds/graphql) into the
// built-in plugin at plugins/graphql. Run it again after editing the playground:
//
//   node scripts/playgrounds/convert-graphql.mjs [path/to/playgrounds/graphql]
//
// Each `group:` becomes a lesson and each NN-id.md a step. The checks stay the
// playground's own code: lib/ and lessons/checks/ are copied to lib-src/ with
// small shims (graphql-yoga, node:vm, node:util, Buffer) from
// scripts/playgrounds/graphql-shims/, and `pnpm --filter @offerpath/plugins build`
// bundles them into lib.js, which the wasm-js runner evaluates in QuickJS.
// Every code step uses `check: lib`.
/* eslint-disable no-console -- a command-line script */
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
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

const source = process.argv[2] ?? join(WORKSPACE, 'interview-lab', 'playgrounds', 'graphql');
const target = join(REPO, 'plugins', 'graphql');
const here = join(REPO, 'scripts', 'playgrounds');
const read = (p) => readFileSync(join(source, p), 'utf8').replace(/\r\n/g, '\n');

// The playground's parser (lib/lessons.js).
function trimBlankLines(lines) {
  let a = 0;
  let b = lines.length;
  while (a < b && !lines[a].trim()) a++;
  while (b > a && !lines[b - 1].trim()) b--;
  return lines.slice(a, b).join('\n');
}
function parseLesson(text, file) {
  const meta = {};
  const sections = {};
  let current = null;
  for (const line of text.split('\n')) {
    const sec = /^=== (\w+)\s*$/.exec(line);
    if (sec) {
      current = sec[1];
      sections[current] = [];
      continue;
    }
    if (current) {
      sections[current].push(line);
      continue;
    }
    const kv = /^(\w+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  const m = /^(\d+)-(.+)\.md$/.exec(file);
  const out = { id: m[2], order: Number(m[1]), ...meta };
  for (const [k, v] of Object.entries(sections)) out[k] = trimBlankLines(v);
  return out;
}

const old = readdirSync(join(source, 'lessons'))
  .filter((f) => /^\d+-.+\.md$/.test(f))
  .sort()
  .map((f) => parseLesson(read(join('lessons', f)), f));

const groups = new Map();
for (const l of old) {
  if (!groups.has(l.group)) groups.set(l.group, []);
  groups.get(l.group).push(l);
}

const files = {};
const kinds = {};
const extOf = (l) => (l.lang === 'graphql' ? 'graphql' : 'js');
const WEIGHT = { basics: 3, errors: 3, performance: 3, 'building-a-server': 3 };
let lessonOrder = 0;
for (const [group, lessons] of groups) {
  const { order, title } = splitGroup(group);
  lessonOrder = order || lessonOrder + 1;
  const lessonId = slug(title);
  const dir = `lessons/${pad(lessonOrder)}-${lessonId}`;
  const steps = lessons.map((l, i) => {
    kinds[l.id] = l.kind;
    const isCode = l.kind !== 'read' && l.solution !== undefined;
    const stepDir = `${dir}/steps/${pad(i + 1)}-${l.id}`;
    if (isCode) {
      files[`${stepDir}/starter.${extOf(l)}`] = (l.starter ?? '') + '\n';
      files[`${stepDir}/solution.${extOf(l)}`] = l.solution + '\n';
      if (l.variables) files[`${stepDir}/variables.json`] = l.variables + '\n';
    }
    return {
      id: l.id,
      meta: {
        title: l.title,
        kind: isCode ? 'code' : 'read',
        lang: isCode ? (l.lang === 'graphql' ? 'graphql' : 'javascript') : undefined,
        check: isCode ? 'lib' : undefined,
        minutes: isCode ? 5 : 3,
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
      order: lessonOrder,
      minutes: steps.reduce((n, s) => n + s.meta.minutes, 0),
      interviewWeight: WEIGHT[lessonId] ?? 2,
      topics: ['graphql'],
      project: /final/i.test(title) || lessons.some((l) => /final/.test(l.id)) ? true : undefined,
    },
    steps,
  });
}

files['questions.md'] = read('content/interview-questions.md');
files['db-api.md'] = read('content/db-api.md');
files['plugin.json'] = JSON.stringify(
  {
    id: 'graphql',
    version: '1.0.0',
    format: 1,
    title: 'GraphQL',
    summary:
      'Write queries, then your own schema and resolvers. Errors, partial failure, DataLoader, pagination.',
    topics: ['graphql', 'apollo', 'graphql-yoga', 'api', 'apis', 'dataloader'],
    runtime: { kind: 'wasm-js', engine: 'quickjs+graphql-js@16', lib: 'lib.js', timeoutMs: 8000 },
    offline: true,
    phone: 'read-and-predict',
    project: 'a jobs board API',
    dependsOn: [],
    recommends: [],
    lessons: 'lessons/',
    questions: 'questions.md',
    license: 'personal',
    source: 'interview-lab/playgrounds/graphql',
  },
  null,
  2,
);

writePlugin(target, files);

// lib-src: the playground's engine and checks, plus the shims, for build.mjs to bundle.
const libSrc = join(target, 'lib-src');
rmSync(libSrc, { recursive: true, force: true });
mkdirSync(join(libSrc, 'lessons'), { recursive: true });
cpSync(join(source, 'lib'), join(libSrc, 'lib'), { recursive: true });
rmSync(join(libSrc, 'lib', 'lessons.js'), { force: true }); // reads files with node:fs; not needed
cpSync(join(source, 'lessons', 'checks'), join(libSrc, 'lessons', 'checks'), { recursive: true });
mkdirSync(join(libSrc, 'shims'), { recursive: true });
for (const f of ['yoga.js', 'vm.js', 'util.js', 'buffer.js']) {
  cpSync(join(here, 'graphql-shims', f), join(libSrc, 'shims', f));
}
cpSync(join(here, 'graphql-shims', 'index.js'), join(libSrc, 'index.js'));
writePlugin(
  target,
  {
    'lib-src/lesson-kinds.js': `// The playground's lesson kinds (client, sdl, server, custom, read), by step id.\nexport const lessonKinds = ${JSON.stringify(kinds, null, 2)};`,
  },
  { clean: false },
);
console.log(`plugins/graphql: ${groups.size} lessons, ${old.length} steps.`);
