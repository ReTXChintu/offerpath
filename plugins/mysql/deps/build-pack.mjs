// The MySQL dependency pack's build step, run by scripts/playgrounds/build-packs.mjs
// inside the pack folder after `npm ci`, with the pinned Node. It puts into pack-data/:
//
//   mysql/   the pinned MySQL Community Server, only what running it needs
//   data/    a ready data folder: the accounts and the sample shop (harness/seed.mjs),
//            so the first check on the learner's computer copies a folder instead of
//            initialising a server (about 20 s)
//
// The download comes from Oracle's server, is checked against its sha256
// (harness/version.mjs) and kept in .cache/playground-packs/ for the next build.
/* eslint-disable no-console -- a build script */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import mysql from 'mysql2/promise';

import { ACCOUNTS_SQL, SEED_SQL } from './harness/seed.mjs';
import { initialize, startServer } from './harness/server.mjs';
import { MYSQL_BUILDS, MYSQL_VERSION } from './harness/version.mjs';

const platform = `${process.platform}-${process.arch}`;
const build = MYSQL_BUILDS[platform];
if (!build) throw new Error(`No pinned MySQL for ${platform} in plugins/mysql/harness/version.mjs.`);

const here = process.cwd();
// The stage is .cache/playground-packs/stage/mysql: keep the download beside it.
const cache = path.basename(path.dirname(here)) === 'stage' ? path.resolve(here, '..', '..') : here;
const packData = path.join(here, 'pack-data');
const base = path.join(packData, 'mysql');
const data = path.join(packData, 'data');
/** Windows' own tar (bsdtar) reads zip files; Git Bash's GNU tar doesn't. */
const TAR =
  process.platform === 'win32'
    ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';

const sha256File = async (file) => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
};
const sizeOf = (dir) =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .reduce((n, e) => n + statSync(path.join(e.parentPath, e.name)).size, 0);
const mb = (n) => `${(n / 1e6).toFixed(0)} MB`;

async function download() {
  const archive = path.join(cache, build.url.split('/').pop());
  if (!existsSync(archive)) {
    console.log(`[mysql pack] Downloading MySQL ${MYSQL_VERSION} for ${platform}…`);
    const res = await fetch(build.url);
    if (!res.ok) throw new Error(`${build.url}: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${archive}.part`));
    renameSync(`${archive}.part`, archive);
  }
  const sum = await sha256File(archive);
  if (sum !== build.sha256) {
    rmSync(archive, { force: true });
    throw new Error(`MySQL download checksum mismatch: ${sum}, expected ${build.sha256}.`);
  }
  return archive;
}

function unpack(archive) {
  rmSync(packData, { recursive: true, force: true });
  mkdirSync(packData, { recursive: true });
  const wanted = build.keep.map((p) => `${build.dir}/${p}`);
  const wild = process.platform === 'win32' ? [] : ['--wildcards'];
  execFileSync(TAR, ['-xf', archive, '-C', packData, ...wild, ...wanted], { stdio: 'inherit' });
  renameSync(path.join(packData, build.dir), base);
}

/**
 * Linux only: mysqld needs libaio and libnuma from the system (Ubuntu 24.04
 * names the first one libaio.so.1t64). They go into the pack beside MySQL's own libraries.
 */
function linuxLibraries() {
  const found = execFileSync('/sbin/ldconfig', ['-p'], { encoding: 'utf8' }).split('\n');
  for (const [name, re] of [
    ['libaio.so.1', /libaio\.so\.1(t64)? .*x86-64.* => (.+)$/],
    ['libnuma.so.1', /libnuma\.so\.1 .*x86-64.* => (.+)$/],
  ]) {
    const file = found.map((l) => re.exec(l)?.at(-1)).find(Boolean);
    if (!file) throw new Error(`mysqld needs ${name}: install it (Ubuntu: apt-get install libaio1t64 libnuma1).`);
    copyFileSync(realpathSync(file), path.join(base, 'lib', 'private', name));
  }
}

const started = Date.now();
unpack(await download());
if (process.platform === 'linux') linuxLibraries();
initialize({ base, data });
const setup = 'build-only';
const server = await startServer({
  base,
  data,
  initSql: [...ACCOUNTS_SQL, `ALTER USER 'harness'@'127.0.0.1' IDENTIFIED BY '${setup}'`].join(';\n') + ';\n',
});
try {
  const db = await mysql.createConnection({ host: '127.0.0.1', port: server.port, user: 'harness', password: setup, allowPublicKeyRetrieval: true });
  const [[{ v }]] = await db.query('SELECT VERSION() AS v');
  if (!v.startsWith(MYSQL_VERSION)) throw new Error(`The server says it is ${v}, not ${MYSQL_VERSION}.`);
  for (const sql of SEED_SQL) await db.query(sql);
  // A slow shutdown writes everything into the data files, so the redo log can start empty.
  await db.query('SET GLOBAL innodb_fast_shutdown = 0');
  const gone = new Promise((resolve) => server.child.once('exit', resolve));
  await db.query('SHUTDOWN');
  db.destroy();
  await gone;
} finally {
  await server.stop();
}
// Made again at every start; keys and the server's id must not be shared between computers.
for (const name of readdirSync(data)) {
  if (/\.(pem|pid|log|sql|err)$|^auto\.cnf$|^#ib_|^#innodb_temp$|^ib_buffer_pool$|^ibtmp1$/.test(name))
    rmSync(path.join(data, name), { recursive: true, force: true });
}
console.log(
  `[mysql pack] MySQL ${MYSQL_VERSION}: server ${mb(sizeOf(base))}, data ${mb(sizeOf(data))}, in ${((Date.now() - started) / 1000).toFixed(0)} s`,
);
