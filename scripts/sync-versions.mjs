#!/usr/bin/env node
/**
 * Sets one version across the whole repo. release-it bumps the root
 * package.json and then runs this (see .release-it.json), so a single
 * `pnpm release` keeps all of these in step:
 *
 *   apps/*\/package.json, packages/*\/package.json   "version"
 *   apps/desktop/src-tauri/tauri.conf.json          "version"  (installer + in-app version)
 *   apps/chrome-extension/manifest.json             "version"  (Chrome reloads it when it changes)
 *   Cargo.toml [workspace.package]                  version    (all Rust crates)
 *   Cargo.lock                                      the workspace crates' entries
 *   apps/mobile/pubspec.yaml                        version: X.Y.Z+N  (N incremented)
 *
 * Usage:
 *   node scripts/sync-versions.mjs 1.2.3     set everything to 1.2.3
 *   node scripts/sync-versions.mjs --check   fail if anything disagrees with the root package.json
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const RUST_CRATES = ['offerpath-core', 'offerpath-desktop', 'offerpath-playgrounds'];
const TAURI_CONF = 'apps/desktop/src-tauri/tauri.conf.json';
const EXTENSION = 'apps/chrome-extension/manifest.json';
const PUBSPEC = 'apps/mobile/pubspec.yaml';

const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const write = (rel, text) => writeFileSync(path.join(root, rel), text);

/** Replace exactly one match of `pattern`, or throw: never write a file silently unchanged. */
function replaceOnce(rel, pattern, replacement) {
  const text = read(rel);
  const flags = pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g';
  const matches = text.match(new RegExp(pattern.source, flags));
  if (!matches || matches.length !== 1) {
    throw new Error(
      `${rel}: expected exactly one match for ${pattern}, found ${matches?.length ?? 0}`,
    );
  }
  write(rel, text.replace(pattern, replacement));
}

function workspacePackageJsons() {
  return ['apps', 'packages'].flatMap((group) =>
    existsSync(path.join(root, group))
      ? readdirSync(path.join(root, group))
          .map((dir) => path.join(group, dir, 'package.json').replaceAll('\\', '/'))
          .filter((rel) => existsSync(path.join(root, rel)))
      : [],
  );
}

/** Every place a version lives, as [label, current version]. */
function currentVersions() {
  const out = [['package.json', JSON.parse(read('package.json')).version]];
  for (const rel of workspacePackageJsons()) out.push([rel, JSON.parse(read(rel)).version]);
  out.push([TAURI_CONF, JSON.parse(read(TAURI_CONF)).version]);
  out.push([EXTENSION, JSON.parse(read(EXTENSION)).version]);
  out.push([
    'Cargo.toml',
    read('Cargo.toml').match(/\[workspace\.package\][^[]*?\r?\nversion = "([^"]+)"/)?.[1],
  ]);
  if (existsSync(path.join(root, 'Cargo.lock'))) {
    const lock = read('Cargo.lock');
    for (const name of RUST_CRATES) {
      out.push([
        `Cargo.lock (${name})`,
        lock.match(new RegExp(`name = "${name}"\\r?\\nversion = "([^"]+)"`))?.[1],
      ]);
    }
  }
  out.push([PUBSPEC, read(PUBSPEC).match(/^version: *([^+\s]+)/m)?.[1]]);
  return out;
}

function setVersion(version) {
  for (const rel of workspacePackageJsons())
    replaceOnce(rel, /^(  "version": )"[^"]*"/m, `$1"${version}"`);
  replaceOnce(TAURI_CONF, /^(  "version": )"[^"]*"/m, `$1"${version}"`);
  replaceOnce(EXTENSION, /^(  "version": )"[^"]*"/m, `$1"${version}"`);
  replaceOnce(
    'Cargo.toml',
    /(\[workspace\.package\][^[]*?\r?\nversion = )"[^"]*"/,
    `$1"${version}"`,
  );
  if (existsSync(path.join(root, 'Cargo.lock'))) {
    for (const name of RUST_CRATES) {
      replaceOnce(
        'Cargo.lock',
        new RegExp(`(name = "${name}"\\r?\\nversion = )"[^"]*"`),
        `$1"${version}"`,
      );
    }
  }
  // Keep the local build number increasing; CI builds override it with the run number.
  const build = Number(read(PUBSPEC).match(/^version: *[^+\s]+\+(\d+)/m)?.[1] ?? 0) + 1;
  replaceOnce(PUBSPEC, /^version: *[^\s]+/m, `version: ${version}+${build}`);
}

const arg = process.argv[2];
if (arg === '--check') {
  const versions = currentVersions();
  const expected = versions[0][1];
  const wrong = versions.filter(([, v]) => v !== expected);
  for (const [label, v] of versions)
    console.log(`${v === expected ? 'ok ' : 'BAD'} ${label}: ${v}`);
  if (wrong.length) {
    console.error(
      `\n${wrong.length} file(s) disagree with package.json (${expected}). Run: node scripts/sync-versions.mjs ${expected}`,
    );
    process.exit(1);
  }
} else if (arg && SEMVER.test(arg)) {
  setVersion(arg);
  console.log(`All apps set to ${arg}.`);
} else {
  console.error('Usage: node scripts/sync-versions.mjs <x.y.z> | --check');
  process.exit(2);
}
