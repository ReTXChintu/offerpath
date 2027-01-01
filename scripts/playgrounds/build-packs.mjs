#!/usr/bin/env node
// Builds the dependency packs of Learn's Node plugins (docs/learn.md, "Node
// plugins"), for this computer's OS and CPU, with the pinned Node from
// plugins/runtime-node.json (so native modules match the desktop's Node):
//
//   node scripts/playgrounds/build-packs.mjs [rest testing orm node react mongodb docker git python aws dotnet nextjs c cpp dart microservices nestjs mysql redis kubernetes azure angular auth ai java vue go elasticsearch pyweb grpc linux] [--keep]
//
// For each plugin: `npm ci` (or `npm install` the first time, which writes
// deps/package-lock.json to commit) in a staging folder, the plugin's own
// build step (deps/build-pack.mjs) if it has one, then a .tar.gz of
// node_modules/ and pack-data/ in .cache/playground-packs/out/. Its sha256,
// download size and unpacked size go into plugins/packs.json (committed: the
// plugin library shows these sizes). The archives are published, never committed.
// `--install` also puts each pack into plugins/<id>/ (node_modules/ and
// pack-data/, both ignored by git), so `pnpm plugins:verify` runs the checks
// in the Node helper against the real pack, with plugins/<id>/ as the root.
/* eslint-disable no-console -- a command-line script */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { REPO } from './shared.mjs';

const args = process.argv.slice(2);
const ids = args.filter((a) => !a.startsWith('--'));
const install = args.includes('--install');
const keep = args.includes('--keep');
const only = ids.length
  ? ids
  : [
      'rest',
      'testing',
      'orm',
      'node',
      'react',
      'mongodb',
      'docker',
      'git',
      'python',
      'aws',
      'dotnet',
      'nextjs',
      'c',
      'cpp',
      'dart',
      'microservices',
      'nestjs',
      'mysql',
      'redis',
      'kubernetes',
      'azure',
      'angular',
      'auth',
      'ai',
      'java',
      'vue',
      'go',
      'elasticsearch',
      'pyweb',
      'grpc',
      'linux',
    ];

const pin = JSON.parse(readFileSync(join(REPO, 'plugins', 'runtime-node.json'), 'utf8'));
export const platform = `${process.platform}-${process.arch}`;
const cache = join(REPO, '.cache', 'playground-packs');
const out = join(cache, 'out');
mkdirSync(out, { recursive: true });

/** Windows' own tar (bsdtar) reads zip files and writes gzip; Git Bash's GNU tar doesn't. */
const TAR =
  process.platform === 'win32'
    ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';

export const sha256File = (file) =>
  new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => hash.update(d))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });

function dirSize(dir) {
  let total = 0;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    total += st.isDirectory() ? dirSize(full) : st.size;
  }
  return total;
}

/** The pinned Node for this platform, downloaded once and checked. */
async function pinnedNode() {
  const build = pin.builds[platform];
  if (!build) throw new Error(`No pinned Node for ${platform} in plugins/runtime-node.json.`);
  const dir = join(cache, `node-v${pin.version}-${platform}`);
  const bin = join(dir, build.binary);
  const top = join(dir, build.binary.split('/')[0]);
  const npm = join(
    top,
    process.platform === 'win32' ? 'node_modules' : 'lib/node_modules',
    'npm',
    'bin',
    'npm-cli.js',
  );
  if (existsSync(bin)) return { node: bin, npm };
  const archive = join(cache, build.url.split('/').pop());
  if (!existsSync(archive)) {
    console.log(`Downloading Node ${pin.version} for ${platform}…`);
    const res = await fetch(build.url);
    if (!res.ok) throw new Error(`${build.url}: HTTP ${res.status}`);
    writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  }
  const sum = await sha256File(archive);
  if (sum !== build.sha256) {
    rmSync(archive, { force: true });
    throw new Error(`Node download checksum mismatch: ${sum}, expected ${build.sha256}.`);
  }
  mkdirSync(dir, { recursive: true });
  execFileSync(TAR, ['-xf', archive, '-C', dir], { stdio: 'inherit' });
  return pinnedNode();
}

async function buildPack(id, node) {
  const deps = join(REPO, 'plugins', id, 'deps');
  const manifest = JSON.parse(readFileSync(join(REPO, 'plugins', id, 'plugin.json'), 'utf8'));
  const stage = join(cache, 'stage', id);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  cpSync(join(deps, 'package.json'), join(stage, 'package.json'));
  const lock = join(deps, 'package-lock.json');
  const env = {
    ...process.env,
    npm_config_update_notifier: 'false',
    npm_config_fund: 'false',
    npm_config_audit: 'false',
    PRISMA_HIDE_UPDATE_MESSAGE: '1',
  };
  // npm runs install scripts with the Node it runs on: put the pinned one first on PATH.
  env.PATH = `${join(node.node, '..')}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`;
  if (existsSync(lock)) {
    cpSync(lock, join(stage, 'package-lock.json'));
    execFileSync(node.node, [node.npm, 'ci', '--omit=dev'], { cwd: stage, stdio: 'inherit', env });
  } else {
    execFileSync(node.node, [node.npm, 'install', '--omit=dev'], {
      cwd: stage,
      stdio: 'inherit',
      env,
    });
    cpSync(join(stage, 'package-lock.json'), lock);
    console.log(`${id}: wrote plugins/${id}/deps/package-lock.json (commit it).`);
  }
  // A plugin with no dependencies (Node.js uses only built-ins) still ships an empty node_modules/.
  mkdirSync(join(stage, 'node_modules'), { recursive: true });
  if (existsSync(join(deps, 'build-pack.mjs'))) {
    cpSync(join(REPO, 'plugins', id, 'harness'), join(stage, 'harness'), { recursive: true });
    cpSync(join(deps, 'build-pack.mjs'), join(stage, 'build-pack.mjs'));
    execFileSync(node.node, ['build-pack.mjs'], { cwd: stage, stdio: 'inherit', env });
    rmSync(join(stage, 'harness'), { recursive: true, force: true });
    rmSync(join(stage, 'build-pack.mjs'), { force: true });
  }
  mkdirSync(join(stage, 'pack-data'), { recursive: true });
  const file = `${id}-deps-${manifest.runtime.deps}-node${pin.major}-${platform}.tar.gz`;
  const archive = join(out, file);
  rmSync(archive, { force: true });
  execFileSync(TAR, ['-czf', archive, '-C', stage, 'node_modules', 'pack-data', 'package.json'], {
    stdio: 'inherit',
  });
  const entry = {
    file,
    sha256: await sha256File(archive),
    size: statSync(archive).size,
    installedSize: dirSize(stage),
  };
  if (install) {
    // For `pnpm plugins:verify`: the plugin folder is the helper's root.
    for (const name of ['node_modules', 'pack-data']) {
      rmSync(join(REPO, 'plugins', id, name), { recursive: true, force: true });
      renameSync(join(stage, name), join(REPO, 'plugins', id, name));
    }
  }
  if (!keep) rmSync(stage, { recursive: true, force: true });
  return { deps: manifest.runtime.deps, ...entry };
}

const packsFile = join(REPO, 'plugins', 'packs.json');
const packs = existsSync(packsFile) ? JSON.parse(readFileSync(packsFile, 'utf8')) : { packs: {} };
const node = await pinnedNode();
for (const id of only) {
  const t = Date.now();
  const { deps, ...build } = await buildPack(id, node);
  const current = packs.packs[id];
  packs.packs[id] = {
    deps,
    node: pin.major,
    builds: { ...(current?.deps === deps ? current.builds : {}), [platform]: build },
  };
  console.log(
    `${id}: ${build.file}, ${(build.size / 1e6).toFixed(1)} MB download, ${(build.installedSize / 1e6).toFixed(1)} MB unpacked, in ${((Date.now() - t) / 1000).toFixed(0)} s`,
  );
}
packs.comment =
  'Written by scripts/playgrounds/build-packs.mjs: the dependency packs of the Node plugins, per OS. The archives are published to the server (docs/learn.md), not committed.';
packs.node = pin.version;
writeFileSync(packsFile, JSON.stringify(packs, null, 2) + '\n');
