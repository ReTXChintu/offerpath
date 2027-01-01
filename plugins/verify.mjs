#!/usr/bin/env node
// pnpm plugins:verify [id …] [--jobs N] [--verbose]: proves each plugin is
// sound, the same way the playgrounds' own verify scripts did, through the
// same engines the app runs:
//   - the plugin loads (format, every step's files, hints);
//   - every code step's solution passes all its checks;
//   - every code step's starter fails at least one check (and does not crash the runner);
//   - every code step has at least one hint;
//   - every review variant's solution passes and its starter fails, like its step;
//   - a step with stretch checks (the missions' silver goal): the solution passes
//     them too, and its `first-try.js`, when there is one, passes the step but
//     misses a stretch check (bronze, not silver).
// Node plugins (rest, testing, orm) run in Offerpath's Node helper
// (packages/playgrounds/node-helper), with plugins/<id>/ as the root: its
// dependency pack must be there (node scripts/playgrounds/build-packs.mjs <id> --install).
// Page plugins (html, css, tailwind; runtime "dom") are checked in a real browser engine:
// Playwright's Chromium opens a blank page with the desktop's own Content
// Security Policy, and the same page reader as the app renders each solution
// and starter in sandboxed frames (docs/learn.md, "Pages in a real browser
// engine"). Chromium must be installed
// (pnpm --filter @offerpath/web exec playwright install chromium); a page that
// tries to load anything fails the plugin.
// A plugin that needs a tool this computer lacks (manifest `requires`: the .NET 8
// SDK, a Dart SDK, a reachable AWS emulator) is skipped with a clear note, not failed, so CI
// runs where the tool is missing; `--strict` makes a skip a failure.
// For them also:
//   - the solution's demo output has no errors;
//   - a step with mutants (Testing) has at least two, and the solution kills every one
//     (a mutant whose search text is missing or found twice can't be planted, and fails).
/* eslint-disable no-console -- a command-line script */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { stretchPassed, withVariant } from '@offerpath/playgrounds';
import { startHelper } from '@offerpath/playgrounds/node-helper/client';
import { createBrowserPageHost, createNodeChecker } from '@offerpath/playgrounds/node';

import { BUILT_IN, bundlePlugin } from './build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const jobsAt = args.indexOf('--jobs');
const jobs = jobsAt >= 0 ? Number(args[jobsAt + 1]) : null;
const ids = args.filter((a, i) => !a.startsWith('-') && (jobsAt < 0 || i !== jobsAt + 1));
const only = ids.length ? ids : BUILT_IN;
const verbose = args.includes('--verbose');
const strict = args.includes('--strict');
let failed = 0;

/**
 * The Node the packs were built for (their native modules need it): the
 * pinned one build-packs.mjs downloaded, else OFFERPATH_PLAYGROUND_NODE, else this one.
 */
function helperNode() {
  if (process.env.OFFERPATH_PLAYGROUND_NODE) return process.env.OFFERPATH_PLAYGROUND_NODE;
  const pin = JSON.parse(readFileSync(join(here, 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const pinned =
    build &&
    join(
      here,
      '..',
      '.cache',
      'playground-packs',
      `node-v${pin.version}-${platform}`,
      build.binary,
    );
  if (pinned && existsSync(pinned)) return pinned;
  if (Number(process.versions.node.split('.')[0]) !== pin.major)
    console.warn(
      `Node ${process.version} is not the pinned ${pin.version}: run build-packs.mjs first, or native modules may not load.`,
    );
  return process.execPath;
}

/** A plugin setting as this computer has it: `plugins/<id>/settings.json` (ignored by git), else its default. */
export function settingOf(id, manifest, key) {
  const file = join(here, id, 'settings.json');
  if (existsSync(file)) {
    try {
      const v = JSON.parse(readFileSync(file, 'utf8'))[key];
      if (typeof v === 'string' && v.trim()) return v.trim();
    } catch {
      /* the default below */
    }
  }
  return (manifest.settings ?? []).find((s) => s.key === key)?.default;
}

/** Why this computer can't verify the plugin (a missing tool), or null. */
async function missingRequirement(id, manifest) {
  for (const need of manifest.requires ?? []) {
    if (need === 'dotnet-sdk-8') {
      const r = spawnSync('dotnet', ['--list-sdks'], {
        encoding: 'utf8',
        shell: false,
        timeout: 20_000,
      });
      if (r.status !== 0 || !/^8\./m.test(r.stdout ?? ''))
        return 'needs the .NET 8 SDK (dotnet --list-sdks shows no 8.x SDK here)';
    } else if (need === 'dart-sdk-3') {
      // The plugin's own finder: PATH, Flutter's bin, the usual install folders.
      const { findDart } = await import('./dart/harness/sdk.mjs');
      const dart = findDart();
      if (!dart.ok)
        return dart.error === 'old-dart'
          ? `needs Dart 3.0 or newer (this computer has Dart ${dart.version})`
          : 'needs the Dart SDK, 3.0 or newer (no dart on PATH here, on its own or inside Flutter)';
    } else if (need === 'aws-emulator') {
      const endpoint = settingOf(id, manifest, 'endpoint');
      try {
        await fetch(endpoint, { signal: AbortSignal.timeout(4000) });
      } catch {
        return `needs the AWS emulator at ${endpoint}, which can't be reached from here (set another endpoint in plugins/${id}/settings.json, e.g. a local moto on http://127.0.0.1:4566)`;
      }
    }
  }
  return null;
}

/**
 * What the desktop app gives the helper (`minimal_env` in
 * crates/offerpath-playgrounds/src/helper.rs): no TEMP, no home folder. A lab
 * that needs one passes with a full environment and fails in the app.
 */
const APP_ENV = Object.fromEntries(
  ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC', 'PATHEXT', 'LANG']
    .filter((k) => process.env[k] !== undefined)
    .map((k) => [k, process.env[k]]),
);
// On Windows, Node gives a child these from its own environment when they are
// missing, so they are there, but empty: the same as not set.
if (process.platform === 'win32')
  for (const k of ['TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN'])
    APP_ENV[k] = '';

/** The Node helper as a checker: one run per check, like the desktop. */
async function createHelperChecker(id, plugin) {
  const root = join(here, id);
  if (!existsSync(join(root, 'node_modules'))) {
    throw new Error(
      `plugins/${id} has no dependency pack. Run: node scripts/playgrounds/build-packs.mjs ${id} --install`,
    );
  }
  const helper = await startHelper({ node: helperNode(), roots: [root], env: APP_ENV });
  const { runtime } = plugin.manifest;
  return {
    check: (step, code) =>
      helper.run({
        root,
        content: root,
        harness: runtime.harness,
        services: runtime.services,
        timeoutMs: runtime.timeoutMs,
        memoryMb: runtime.memoryMb,
        // The first ORM run waits for the in-memory MongoDB.
        setupTimeoutMs: 120_000,
        step: {
          id: step.id,
          key: step.key,
          title: step.title,
          check: step.check,
          starter: step.starter,
          solution: step.solution,
          checks: step.checks,
          extra: step.extra,
        },
        code,
      }),
    close: () => helper.stop(),
  };
}

/**
 * A page plugin's checker: Chromium, a blank page under the desktop's policy,
 * and the app's page reader in it. `requests` lists what pages tried to load.
 */
async function createBrowserChecker(id, plugin) {
  const install = 'pnpm --filter @offerpath/web exec playwright install chromium';
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    throw new Error(
      `plugins/${id} is checked in a real browser, and Playwright is missing. Run: pnpm install`,
    );
  }
  if (!existsSync(chromium.executablePath())) {
    throw new Error(
      `plugins/${id} is checked in a real browser, and Playwright's Chromium is not on this computer. Run: ${install}`,
    );
  }
  const tauri = JSON.parse(
    readFileSync(join(here, '..', 'apps', 'desktop', 'src-tauri', 'tauri.conf.json'), 'utf8'),
  );
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const host = await createBrowserPageHost(page, { csp: tauri.app.security.csp });
    const checker = await createNodeChecker(plugin, { page: host });
    return { check: checker.check, requests: host.requests, close: () => browser.close() };
  } catch (e) {
    await browser.close();
    throw e;
  }
}

// aws: one at a time, since every run resets its lesson's resources on the shared emulator.
// nextjs: one at a time, since every run writes into the one project its dev server serves.
// linux: one at a time, since there is one machine per helper, and a check has it for itself.
const DEFAULT_JOBS = { testing: 2, orm: 3, rest: 4, aws: 1, nextjs: 1, linux: 1 };

for (const id of only) {
  if (!BUILT_IN.includes(id)) {
    console.error(`Unknown plugin "${id}". Built in: ${BUILT_IN.join(', ')}.`);
    process.exit(2);
  }
  const started = Date.now();
  const { plugin } = await bundlePlugin(id);
  const node = plugin.manifest.runtime.kind === 'node';
  const dom = plugin.manifest.runtime.kind === 'dom';
  const missing = await missingRequirement(id, plugin.manifest);
  if (missing) {
    console.log(`\n${id}: SKIPPED, ${missing}.`);
    if (strict) failed++;
    continue;
  }
  let checker;
  try {
    checker = node
      ? await createHelperChecker(id, plugin)
      : dom
        ? await createBrowserChecker(id, plugin)
        : await createNodeChecker(plugin);
  } catch (e) {
    console.log(`\n${id}: ${e.message}`);
    failed++;
    continue;
  }
  console.log(
    `\n${id} ${plugin.manifest.version}: ready in ${((Date.now() - started) / 1000).toFixed(1)} s${node ? ' (Node helper)' : dom ? ' (Chromium, under the desktop policy)' : ''}`,
  );
  const problems = [];
  let verified = 0;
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
  const total = checked.length;

  async function verify({ step, key }) {
    const t = Date.now();
    const mine = [];
    if (!step.hints.length) mine.push('no hint');
    const sol = await checker.check(step, step.solution ?? '').catch((e) => ({ crash: e.message }));
    const sta = await checker.check(step, step.starter ?? '').catch((e) => ({ crash: e.message }));
    if (sol.crash) mine.push(`solution crashed the runner: ${sol.crash}`);
    else if (!sol.passed) {
      for (const c of sol.checks.filter((c) => !c.ok))
        mine.push(`solution fails "${c.label}": ${c.message ?? ''}`);
      if (!sol.checks.length) mine.push('solution: no checks ran');
    }
    if (node && !sol.crash) {
      for (const o of sol.output ?? [])
        if (o.type === 'text' && o.tone === 'error') mine.push(`solution output: ${o.text}`);
      const mutants = sol.checks.filter((c) => c.id.startsWith('mutant-'));
      const meta = step.extra['meta.json'] ? JSON.parse(step.extra['meta.json']) : null;
      if (meta && meta.mutants.length < 2)
        mine.push(`only ${meta.mutants.length} mutant(s); want 2-4`);
      if (meta && mutants.length !== meta.mutants.length)
        mine.push(`${meta.mutants.length} mutants, ${mutants.length} checked`);
    }
    if (!sol.crash && sol.passed && !stretchPassed(sol.checks)) {
      for (const c of sol.checks.filter((c) => c.stretch && !c.ok))
        mine.push(`solution misses the stretch goal "${c.label}": ${c.message ?? ''}`);
    }
    const firstTry = step.extra['first-try.js'];
    if (firstTry !== undefined) {
      const ft = await checker.check(step, firstTry).catch((e) => ({ crash: e.message }));
      if (ft.crash) mine.push(`first try crashed the runner: ${ft.crash}`);
      else if (!ft.passed)
        for (const c of ft.checks.filter((c) => !c.ok && !c.stretch))
          mine.push(`first try fails "${c.label}" (it should pass): ${c.message ?? ''}`);
      else if (stretchPassed(ft.checks))
        mine.push('first try reaches the stretch goal too (it should miss it)');
    }
    if (sta.crash) mine.push(`starter crashed the runner: ${sta.crash}`);
    else if (sta.passed) mine.push('starter passes every check (it should fail)');
    else if (sta.stopped) mine.push(`starter was stopped: ${sta.checks[0]?.message}`);
    const ms = String(Date.now() - t).padStart(6);
    const label = `${key}`.padEnd(52);
    if (mine.length) {
      problems.push(...mine.map((p) => `${key}: ${p}`));
      console.log(`  FAIL ${label} ${ms} ms`);
    } else {
      verified++;
      const red = sta.checks.find((c) => !c.ok);
      const killed = sol.checks.filter((c) => c.id.startsWith('mutant-')).length;
      console.log(
        `  ok   ${label} ${ms} ms${killed ? ` · kills ${killed}/${killed} mutants` : ''}${verbose && red ? `\n       starter: ${red.label}: ${(red.message ?? '').split('\n')[0]}` : ''}`,
      );
    }
  }

  // wasm plugins share one database: one step at a time. Node runs are separate processes.
  const width = node ? (jobs ?? DEFAULT_JOBS[id] ?? 2) : 1;
  const queue = [...checked];
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (queue.length) await verify(queue.shift());
    }),
  );
  // The sandbox and the policy keep a page from loading anything; if one did, say so loudly.
  for (const url of checker.requests ?? []) problems.push(`a page tried to load ${url}`);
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
