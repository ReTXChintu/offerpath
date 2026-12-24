#!/usr/bin/env node
// pnpm plugins:verify [id …]: proves each plugin is sound, the same way the
// playgrounds' own verify scripts did, through the same engines the app runs:
//   - the plugin loads (format, every step's files, hints);
//   - every code step's solution passes all its checks;
//   - every code step's starter fails at least one check (and does not crash the runner);
//   - every code step has at least one hint;
//   - every review variant's solution passes and its starter fails, like its step.
/* eslint-disable no-console -- a command-line script */
import { withVariant } from '@offerpath/playgrounds';
import { createNodeChecker } from '@offerpath/playgrounds/node';

import { BUILT_IN, bundlePlugin } from './build.mjs';

const ids = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const only = ids.length ? ids : BUILT_IN;
const verbose = process.argv.includes('--verbose');
let failed = 0;

for (const id of only) {
  if (!BUILT_IN.includes(id)) {
    console.error(`Unknown plugin "${id}". Built in: ${BUILT_IN.join(', ')}.`);
    process.exit(2);
  }
  const started = Date.now();
  const { plugin } = await bundlePlugin(id);
  const checker = await createNodeChecker(plugin);
  console.log(
    `\n${id} ${plugin.manifest.version}: ready in ${((Date.now() - started) / 1000).toFixed(1)} s`,
  );
  const problems = [];
  let verified = 0;
  let total = 0;
  // Each step, then each of its review variants, as the step it becomes.
  const checked = plugin.lessons.flatMap((lesson) =>
    lesson.steps
      .filter((step) => step.kind === 'code')
      .flatMap((step) => [
        { step, key: step.key },
        ...step.variants.map((v) => ({
          step: withVariant(step, v),
          key: `${step.key} (variant ${v.id})`,
        })),
      ]),
  );
  {
    for (const { step, key } of checked) {
      total++;
      const t = Date.now();
      const mine = [];
      if (!step.hints.length) mine.push('no hint');
      const sol = await checker
        .check(step, step.solution ?? '')
        .catch((e) => ({ crash: e.message }));
      const sta = await checker
        .check(step, step.starter ?? '')
        .catch((e) => ({ crash: e.message }));
      if (sol.crash) mine.push(`solution crashed the runner: ${sol.crash}`);
      else if (!sol.passed) {
        for (const c of sol.checks.filter((c) => !c.ok))
          mine.push(`solution fails "${c.label}": ${c.message ?? ''}`);
        if (!sol.checks.length) mine.push('solution: no checks ran');
      }
      if (sta.crash) mine.push(`starter crashed the runner: ${sta.crash}`);
      else if (sta.passed) mine.push('starter passes every check (it should fail)');
      else if (sta.stopped) mine.push(`starter was stopped: ${sta.checks[0]?.message}`);
      const ms = String(Date.now() - t).padStart(5);
      const label = `${key}`.padEnd(52);
      if (mine.length) {
        problems.push(...mine.map((p) => `${key}: ${p}`));
        console.log(`  FAIL ${label} ${ms} ms`);
      } else {
        verified++;
        const red = sta.checks.find((c) => !c.ok);
        console.log(
          `  ok   ${label} ${ms} ms${verbose && red ? `\n       starter: ${red.label}: ${(red.message ?? '').split('\n')[0]}` : ''}`,
        );
      }
    }
  }
  await checker.close();
  console.log(
    `${id}: ${verified}/${total} code steps and variants verified in ${((Date.now() - started) / 1000).toFixed(1)} s.`,
  );
  if (problems.length) {
    failed++;
    console.log('Problems:\n  ' + problems.join('\n  '));
  }
}
process.exit(failed ? 1 : 0);
