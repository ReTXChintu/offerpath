#!/usr/bin/env node
// Converts the SQL playground (interview-lab/playgrounds/sql) into the
// built-in plugin at plugins/sql. Run it again after editing the playground:
//
//   node scripts/playgrounds/convert-sql.mjs [path/to/playgrounds/sql]
//
// Each `NN-name.md` file becomes one lesson; each `# Lesson:` in it a step.
// `check: query [ordered]` becomes `check: result [ordered]`; the state checks
// in lessons/checks.js become per-step checks.js files, with the helpers they
// share (and the playground's compare.js and sqlsplit.js) in checks-lib.js.
/* eslint-disable no-console -- a command-line script */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  REPO,
  WORKSPACE,
  fnSource,
  hintsBlock,
  lessonFile,
  pad,
  splitGroup,
  writePlugin,
} from './shared.mjs';

const source = process.argv[2] ?? join(WORKSPACE, 'interview-lab', 'playgrounds', 'sql');
const target = join(REPO, 'plugins', 'sql');
const read = (p) => readFileSync(join(source, p), 'utf8').replace(/\r\n/g, '\n');

const SECTION_KEYS = {
  concept: 'concept',
  'say this in the interview': 'interview',
  task: 'task',
  starter: 'starter',
  hint: 'hint',
  solution: 'solution',
};
const codeOf = (text) => {
  const m = /```(?:sql)?\n([\s\S]*?)```/.exec(text ?? '');
  return (m ? m[1] : (text ?? '')).trim() + '\n';
};

// The playground's lesson parser (engine/lessons.js), kept close to the original.
function loadOldLessons() {
  const files = readdirSync(join(source, 'lessons'))
    .filter((f) => /^\d+.*\.md$/.test(f))
    .sort();
  const out = [];
  for (const file of files) {
    const text = read(join('lessons', file));
    for (const part of text.split(/^# Lesson: /m).slice(1)) {
      const nl = part.indexOf('\n');
      const lesson = { title: part.slice(0, nl).trim(), file };
      const body = part.slice(nl + 1);
      const first = body.search(/^## /m);
      for (const line of (first === -1 ? body : body.slice(0, first)).split('\n')) {
        const m = /^(\w+):\s*(.+)$/.exec(line.trim());
        if (m) lesson[m[1]] = m[2].trim();
      }
      for (const s of body.slice(first).split(/^## /m).slice(1)) {
        const i = s.indexOf('\n');
        const key = SECTION_KEYS[s.slice(0, i).trim().toLowerCase()];
        if (!key) throw new Error(`${file}: unknown section in ${lesson.id}`);
        lesson[key] = s.slice(i + 1).trim();
      }
      out.push(lesson);
    }
  }
  return out;
}

const { checks } = await import(pathToFileURL(join(source, 'lessons', 'checks.js')).href);

// checks-lib.js: compare.js, sqlsplit.js and the helpers at the top of checks.js.
const stripModule = (text) =>
  text
    .split('\n')
    .filter((l) => !/^import\s/.test(l))
    .join('\n')
    .replace(/^export (function|const|async function)/gm, '$1');
const checksText = read('lessons/checks.js');
const helpers = checksText.slice(0, checksText.indexOf('export const checks'));
const checkLib = [
  '// Helpers every SQL state check can use. Converted from the SQL playground:',
  '// engine/compare.js, engine/sqlsplit.js and the top of lessons/checks.js.',
  '// ctx.q(sql, params) → rows as objects (values as text), ctx.explain(query) → the plan,',
  '// ctx.db.exec(sql) runs a statement. Return { ok, message } from a check, or use t.',
  '',
  stripModule(read('engine/compare.js')),
  stripModule(read('engine/sqlsplit.js')),
  stripModule(helpers),
].join('\n');

const old = loadOldLessons();
const groups = new Map();
for (const l of old) {
  const key = l.file;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(l);
}

const files = {};
const minutesOf = (l) => Math.max(3, Math.min(8, Math.round((l.concept?.length ?? 0) / 600) + 3));
const WEIGHT = { joins: 3, grouping: 3, subqueries: 3, windows: 3, indexes: 3, transactions: 3 };

for (const [file, lessons] of groups) {
  const fileId = file.replace(/\.md$/, '').replace(/^\d+-/, '');
  const { order, title } = splitGroup(lessons[0].group);
  const dir = `lessons/${pad(order)}-${fileId}`;
  const steps = lessons.map((l, i) => {
    const words = (l.check ?? 'query').split(/\s+/);
    const isState = words[0] === 'state';
    const check = isState ? 'script' : `result${words.includes('ordered') ? ' ordered' : ''}`;
    const stepDir = `${dir}/steps/${pad(i + 1)}-${l.id}`;
    files[`${stepDir}/starter.sql`] = codeOf(l.starter);
    files[`${stepDir}/solution.sql`] = codeOf(l.solution);
    if (isState) {
      const spec = checks[l.id];
      if (!spec) throw new Error(`No state check for ${l.id}`);
      const lines = [
        `// State check for "${l.title}", converted from the SQL playground's lessons/checks.js.`,
        '// It runs after your SQL, on a fresh copy of the sample database.',
        '',
      ];
      if (spec.before) {
        lines.push(
          `export async function before(ctx) {`,
          `  return (${fnSource(spec.before)})(ctx);`,
          `}`,
          '',
        );
      }
      lines.push(
        `export default async function check(ctx, t) {`,
        `  const verdict = await (${fnSource(spec.check)})(ctx);`,
        `  t.verdict(verdict, ${JSON.stringify(l.title)});`,
        `}`,
      );
      files[`${stepDir}/checks.js`] = lines.join('\n');
    }
    return {
      id: l.id,
      meta: { title: l.title, kind: 'code', lang: 'sql', check, minutes: minutesOf(l) },
      sections: {
        concept: l.concept,
        interview: l.interview?.replace(/^"|"$/g, ''),
        task: l.task,
        hints: l.hint ? hintsBlock([l.hint]) : undefined,
      },
    };
  });
  files[`${dir}/lesson.md`] = lessonFile({
    meta: {
      id: fileId,
      title,
      order,
      minutes: steps.reduce((n, s) => n + s.meta.minutes, 0),
      interviewWeight: WEIGHT[fileId] ?? 2,
      topics: ['sql', 'postgresql'],
      project: fileId === 'interview-round' ? true : undefined,
    },
    steps,
  });
}

files['checks-lib.js'] = checkLib;
files['seed.sql'] = read('seed.sql');
files['questions.md'] = read('lessons/questions.md');
files['plugin.json'] = JSON.stringify(
  {
    id: 'sql',
    version: '1.0.0',
    format: 1,
    title: 'SQL (PostgreSQL)',
    summary:
      'Joins, GROUP BY, window functions, indexes and EXPLAIN, transactions, JSONB, plus MySQL differences.',
    topics: ['sql', 'postgresql', 'postgres', 'mysql', 'database', 'databases', 'rdbms'],
    runtime: {
      kind: 'wasm-sql',
      engine: 'pglite@0.6',
      seed: 'seed.sql',
      checkLib: 'checks-lib.js',
      timeoutMs: 20000,
    },
    offline: true,
    phone: 'read-and-predict',
    project: 'an interview round',
    dependsOn: [],
    recommends: [],
    lessons: 'lessons/',
    questions: 'questions.md',
    license: 'personal',
    source: 'interview-lab/playgrounds/sql',
  },
  null,
  2,
);

writePlugin(target, files);
console.log(`plugins/sql: ${groups.size} lessons, ${old.length} steps.`);
