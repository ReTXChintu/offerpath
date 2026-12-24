#!/usr/bin/env node
// Converts the ORM playground (interview-lab/playgrounds/orm) into the plugin
// at plugins/orm. Run it again after editing the playground:
//
//   node scripts/playgrounds/convert-orm.mjs [path/to/playgrounds/orm]
//
// The playground's lessons are JS objects (src/lessons/*.js) whose check(ctx)
// and after() are code. Each `group` becomes a lesson and each object a step,
// with its text in lesson.md and its starter and solution as files. The
// checks stay the playground's own code: src/lessons, src/orms, the seed data
// and the Prisma schema are copied into harness/, which Offerpath's Node helper
// runs (`check: lib`), with scripts/playgrounds/orm-harness/ in place of the
// playground's child.js, run.js, mongo.js and paths.js. The dependency pack's
// build step (deps/build-pack.mjs) generates the Prisma client, the seeded
// template databases and the mongod binary.
/* eslint-disable no-console -- a command-line script */
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO, WORKSPACE, hintsBlock, lessonFile, pad, slug, writePlugin } from './shared.mjs';

const source = process.argv[2] ?? join(WORKSPACE, 'interview-lab', 'playgrounds', 'orm');
const target = join(REPO, 'plugins', 'orm');
const here = join(REPO, 'scripts', 'playgrounds', 'orm-harness');
const read = (p) => readFileSync(join(source, p), 'utf8').replace(/\r\n/g, '\n');

const { lessons } = await import(pathToFileURL(join(source, 'src', 'lessons', 'index.js')).href);
const { scope } = await import(pathToFileURL(join(source, 'src', 'lessons', 'index.js')).href);
const { questions } = await import(pathToFileURL(join(source, 'src', 'questions.js')).href);

const TOPICS = {
  prisma: ['orm', 'prisma'],
  'prisma-schema': ['orm', 'prisma'],
  drizzle: ['orm', 'drizzle'],
  typeorm: ['orm', 'typeorm'],
  sequelize: ['orm', 'sequelize'],
  mongoose: ['mongoose', 'mongodb'],
};
const groups = new Map();
for (const l of lessons) {
  if (!groups.has(l.group)) groups.set(l.group, []);
  groups.get(l.group).push(l);
}

const files = {};
let order = 0;
for (const [group, list] of groups) {
  order++;
  const title = group.replace(/ · /g, ': ');
  const lessonId = slug(group.replace(/&/g, 'and'));
  const dir = `lessons/${pad(order)}-${lessonId}`;
  const final = /final/i.test(group);
  const steps = list.map((l, i) => {
    const isCode = Boolean(l.check && l.solution !== undefined && !l.readOnly);
    const ext = l.orm === 'prisma-schema' ? 'prisma' : 'js';
    const stepDir = `${dir}/steps/${pad(i + 1)}-${l.id}`;
    let concept = l.body ?? '';
    let task = l.task ?? '';
    if (isCode) {
      files[`${stepDir}/starter.${ext}`] = l.starter ?? '';
      files[`${stepDir}/solution.${ext}`] = l.solution;
      if (scope[l.orm] && l.orm !== 'prisma-schema')
        task += `\n\nYour code is the body of an async function on a fresh copy of the sample database. It can use: \`${scope[l.orm]}\`. \`return\` the value the task asks for.`;
    } else if (l.starter) {
      concept += `\n\n### The demo code\n\n\`\`\`${ext === 'js' ? 'js' : ''}\n${l.starter.trimEnd()}\n\`\`\``;
    }
    return {
      id: l.id,
      meta: {
        title: l.title,
        kind: isCode ? 'code' : 'read',
        lang: isCode ? (ext === 'js' ? 'javascript' : 'prisma') : undefined,
        check: isCode ? 'lib' : undefined,
        minutes: isCode ? (final ? 12 : 6) : 4,
      },
      sections: {
        concept,
        interview: l.say?.replace(/^"|"$/g, ''),
        task: isCode ? task : undefined,
        hints: l.hint ? hintsBlock([l.hint.trim()]) : undefined,
      },
    };
  });
  files[`${dir}/lesson.md`] = lessonFile({
    meta: {
      id: lessonId,
      title,
      order,
      minutes: steps.reduce((n, s) => n + s.meta.minutes, 0),
      interviewWeight: /performance|transactions|queries|crud|final/i.test(group) ? 3 : 2,
      topics: [...new Set(list.flatMap((l) => TOPICS[l.orm] ?? ['orm']))],
      project: final ? true : undefined,
    },
    steps,
  });
}

files['questions.md'] =
  '# ORM interview questions\n\n' +
  questions.map((q) => `## ${q.q}\n\n${q.a.trim()}`).join('\n\n') +
  '\n';
files['plugin.json'] = JSON.stringify(
  {
    id: 'orm',
    version: '1.0.0',
    format: 1,
    title: 'ORMs: Prisma, Drizzle, TypeORM, Sequelize, Mongoose',
    summary:
      'The same blog database in five ORMs: CRUD, relations, filters, N+1, transactions, raw SQL. Checks read the SQL your ORM sent.',
    topics: [
      'orm',
      'prisma',
      'drizzle',
      'typeorm',
      'sequelize',
      'mongoose',
      'mongodb',
      'database',
      'databases',
    ],
    runtime: {
      kind: 'node',
      engine: 'node22+prisma@6+sqlite+mongodb-memory-server',
      harness: 'harness/index.mjs',
      services: 'harness/services.mjs',
      node: 22,
      deps: '1.0.0',
      // `prisma validate` alone can take 10 s on a busy Windows machine.
      timeoutMs: 30000,
      memoryMb: 384,
    },
    offline: false,
    phone: 'read-and-predict',
    project: 'an interview round',
    dependsOn: [],
    recommends: ['sql'],
    lessons: 'lessons/',
    questions: 'questions.md',
    license: 'personal',
    source: 'interview-lab/playgrounds/orm',
  },
  null,
  2,
);

writePlugin(target, files);

// harness/: the playground's lessons (with their checks), ORMs, seed and schema,
// plus Offerpath's runner pieces.
const harness = join(target, 'harness');
rmSync(harness, { recursive: true, force: true });
mkdirSync(harness, { recursive: true });
cpSync(join(source, 'src', 'lessons'), join(harness, 'lessons'), { recursive: true });
cpSync(join(source, 'src', 'orms'), join(harness, 'orms'), { recursive: true });
for (const f of ['seed-data.js', 'schema.sql']) cpSync(join(source, 'src', f), join(harness, f));
mkdirSync(join(harness, 'prisma'), { recursive: true });
cpSync(join(source, 'prisma', 'schema.prisma'), join(harness, 'prisma', 'schema.prisma'));
for (const f of ['index.mjs', 'paths.js', 'services.mjs']) cpSync(join(here, f), join(harness, f));
// TypeORM's entities use decorators: compile them once here (the playground did it at setup).
const esbuild = createRequire(join(REPO, 'plugins', 'package.json'))('esbuild');
mkdirSync(join(harness, 'compiled'), { recursive: true });
await esbuild.build({
  entryPoints: [join(source, 'src', 'orms', 'typeorm-entities.ts')],
  outfile: join(harness, 'compiled', 'typeorm-entities.js'),
  format: 'esm',
  platform: 'node',
  bundle: false,
  logLevel: 'warning',
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
});

const pkg = JSON.parse(read('package.json'));
const deps = { ...pkg.dependencies, prisma: pkg.devDependencies.prisma };
rmSync(join(target, 'deps', 'build-pack.mjs'), { force: true });
writePlugin(
  target,
  {
    'deps/package.json': JSON.stringify(
      {
        name: 'offerpath-plugin-orm-deps',
        version: '1.0.0',
        private: true,
        description: "The ORM plugin's dependency pack (scripts/playgrounds/build-packs.mjs).",
        type: 'module',
        dependencies: Object.fromEntries(
          Object.keys(deps)
            .sort()
            .map((k) => [k, deps[k]]),
        ),
      },
      null,
      2,
    ),
  },
  { clean: false },
);
cpSync(join(here, 'build-pack.mjs'), join(target, 'deps', 'build-pack.mjs'));
const code = lessons.filter((l) => l.check && !l.readOnly).length;
console.log(`plugins/orm: ${groups.size} lessons, ${lessons.length} steps (${code} with code).`);
