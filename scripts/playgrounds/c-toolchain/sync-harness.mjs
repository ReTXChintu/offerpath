#!/usr/bin/env node
// The C and C++ plugins share one check harness. plugins/c/harness is the
// source; this copies it to plugins/cpp/harness (a plugin's files must be in
// its own folder: they are what the app installs).
//
//   node scripts/playgrounds/c-toolchain/sync-harness.mjs           copy
//   node scripts/playgrounds/c-toolchain/sync-harness.mjs --check   fail when they differ (CI)
/* eslint-disable no-console -- a command-line script */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const from = join(repo, 'plugins', 'c', 'harness');
const to = join(repo, 'plugins', 'cpp', 'harness');
const check = process.argv.includes('--check');

function walk(dir, base = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, base, out);
    else out.push(relative(base, full).split('\\').join('/'));
  }
  return out;
}

const text = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const source = walk(from);
const target = existsSync(to) ? walk(to) : [];
const different = [
  ...source.filter((f) => !existsSync(join(to, f)) || text(join(from, f)) !== text(join(to, f))),
  ...target.filter((f) => !source.includes(f)),
];

if (check) {
  if (different.length) {
    console.error(
      `plugins/cpp/harness differs from plugins/c/harness (${different.join(', ')}).\nRun: node scripts/playgrounds/c-toolchain/sync-harness.mjs`,
    );
    process.exit(1);
  }
  console.log(`plugins/cpp/harness matches plugins/c/harness (${source.length} files).`);
} else {
  for (const f of target.filter((f) => !source.includes(f))) rmSync(join(to, f), { force: true });
  for (const f of source) {
    mkdirSync(dirname(join(to, f)), { recursive: true });
    writeFileSync(join(to, f), text(join(from, f)));
  }
  console.log(
    `Copied ${source.length} files to plugins/cpp/harness (${different.length} changed).`,
  );
}
