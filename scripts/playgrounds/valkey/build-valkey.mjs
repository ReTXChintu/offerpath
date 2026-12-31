// Builds the server of the Redis plugin's dependency pack (docs/learn.md, "The
// Redis server"): Valkey, from the project's own source, for this computer.
// Called by plugins/redis/deps/build-pack.mjs, which build-packs.mjs runs
// inside the pack folder with the pinned Node.
//
// There is no official Windows build of Redis or Valkey, and this repo ships
// no binary from somebody it can't name, so the pack makes its own:
//
// - Windows: downloads MSYS2's base system and its gcc and make (valkey.json:
//   exact versions, each refused unless its sha256 matches) into
//   .cache/playground-packs/, never installed on the computer, and compiles
//   the source with them. The result needs one file beside it, msys-2.0.dll
//   (the MSYS2 runtime, a fork of Cygwin's).
// - Linux and macOS: compiles it with the system's own cc and make.
//
// The result is pack-data/valkey/: the server, the runtime on Windows,
// licenses/ and valkey.json (what it was built from). It is kept in
// .cache/playground-packs/valkey-<version>-<platform>/, so a second pack takes
// a second; the first build takes 5 to 15 minutes on Windows.
/* eslint-disable no-console -- a build script */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  cpSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, 'valkey.json'), 'utf8'));
const platform = `${process.platform}-${process.arch}`;
const windows = process.platform === 'win32';

/** Bump when the flags or the copied files change, so a kept build is made again. */
const RECIPE = 1;

const MAKE_ARGS = [
  '-C',
  'src',
  'valkey-server',
  // The system's malloc: jemalloc doesn't build on MSYS2, and memory figures should not differ by OS.
  'MALLOC=libc',
  'BUILD_TLS=no',
  'USE_SYSTEMD=no',
  'OPTIMIZATION=-O2',
];

/** Windows' own tar (bsdtar) reads .tar.xz; Git Bash's GNU tar needs a separate xz. */
const TAR = windows ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

function repoRoot() {
  let dir = resolve(here);
  for (;;) {
    if (existsSync(join(dir, 'plugins', 'runtime-node.json'))) return dir;
    const up = dirname(dir);
    if (up === dir) throw new Error('Could not find the repository root from ' + here);
    dir = up;
  }
}

const sha256File = (file) =>
  new Promise((done, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => hash.update(d))
      .on('end', () => done(hash.digest('hex')))
      .on('error', reject);
  });

/** Downloads `url` to `file` unless it is there, and refuses it unless its sha256 is `sha256`. */
async function fetchPinned(url, file, sha256) {
  if (!existsSync(file)) {
    console.log(`[valkey] Downloading ${url.split('/').pop()}…`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const sum = await sha256File(file);
  if (sum !== sha256) {
    rmSync(file, { force: true });
    throw new Error(`${url}: checksum mismatch: ${sum}, expected ${sha256}.`);
  }
  return file;
}

/** `D:\a b\c` as MSYS2 names it: `/d/a b/c`. */
const msysPath = (p) =>
  resolve(p)
    .replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`)
    .split('\\')
    .join('/');

/** Runs a program and keeps what it prints in `log` (a pipe: MSYS2 can't write to Node's append-only handles). */
function logged(log, file, args, options) {
  const r = spawnSync(file, args, { ...options, encoding: 'utf8', maxBuffer: 64e6 });
  appendFileSync(log, `${r.stdout ?? ''}${r.stderr ?? ''}`);
  if (r.status !== 0) {
    const tail = readFileSync(log, 'utf8').split('\n').slice(-30).join('\n');
    throw new Error(
      `[valkey] ${args.at(-1)}\nfailed (${r.error?.message ?? `exit code ${r.status}`}). The end of ${log}:\n${tail}`,
    );
  }
}

/** Runs a command line in MSYS2's bash. Only MSYS2's own programs are on PATH. */
const msys = (home, script, log) =>
  logged(log, join(home, 'usr', 'bin', 'bash.exe'), ['--noprofile', '--norc', '-c', script], {
    env: {
      SystemRoot: process.env.SystemRoot,
      MSYSTEM: 'MSYS',
      PATH: '/usr/bin',
      HOME: '/tmp',
      TMPDIR: '/tmp',
      LANG: 'C',
    },
  });

/** MSYS2 with gcc and make, unpacked in the cache. Returns its folder. */
async function msysToolchain(cache, work, log) {
  const { base, packages, packagesUrl } = pin.msys2;
  const files = [];
  const downloads = join(cache, 'msys2-packages');
  mkdirSync(downloads, { recursive: true });
  for (const [name, sum] of Object.entries(packages))
    files.push(await fetchPinned(packagesUrl + name, join(downloads, name), sum));
  const archive = await fetchPinned(
    base.url,
    join(downloads, base.url.split('/').pop()),
    base.sha256,
  );
  const home = join(work, 'msys64');
  console.log('[valkey] Unpacking MSYS2…');
  execFileSync(TAR, ['-xf', archive, '-C', work], { stdio: 'inherit' });
  // The packages are checked above, so pacman needs no keyring; it checks their dependencies.
  const isRuntime = (f) => /msys2-runtime-\d/.test(f);
  const quoted = (list) => list.map((f) => `'${msysPath(f)}'`).join(' ');
  mkdirSync(join(home, 'tmp'), { recursive: true });
  writeFileSync(
    join(home, 'tmp', 'pacman.conf'),
    '[options]\nArchitecture = x86_64\nSigLevel = Never\nLocalFileSigLevel = Never\n',
  );
  const runtime = files.filter(isRuntime);
  const [name, version] = /(msys2-runtime)-([\d.]+-\d+)-/.exec(runtime[0]).slice(1);
  msys(
    home,
    `exec pacman --config /tmp/pacman.conf -U --noconfirm --needed --assume-installed ${name}=${version} ${quoted(files.filter((f) => !isRuntime(f)))}`,
    log,
  );
  // The runtime itself is replaced from outside, with nothing of MSYS2 running: a shell that
  // swaps the runtime under itself can't start another program.
  const unpacked = join(work, 'runtime');
  mkdirSync(unpacked, { recursive: true });
  execFileSync(TAR, ['-xf', runtime[0], '-C', unpacked, 'usr/bin/msys-2.0.dll'], {
    stdio: 'inherit',
  });
  cpSync(join(unpacked, 'usr', 'bin', 'msys-2.0.dll'), join(home, 'usr', 'bin', 'msys-2.0.dll'));
  return home;
}

const NOTICE = `Valkey ${pin.version}
Built by Offerpath's scripts/playgrounds/valkey/build-valkey.mjs from the project's own source:
${pin.source.url}
(sha256 ${pin.source.sha256}). Not an official Valkey build, and not a Redis one.
valkey-server: BSD 3-clause (valkey-COPYING.txt); with Lua (MIT), hiredis, linenoise and
hdr_histogram (BSD or public domain) and fpconv (Boost) linked in.
`;

const NOTICE_WINDOWS = `
msys-2.0.dll is the MSYS2 runtime (a fork of Cygwin's), unchanged from the MSYS2 project's package
${Object.keys(pin.msys2.packages).find((n) => /msys2-runtime-\d/.test(n))}.
Licence: LGPL version 3 or later, with Cygwin's linking exception (gpl-3.0.txt; https://www.gnu.org/licenses/lgpl-3.0.txt; the exception: https://cygwin.com/licensing.html).
Its source: https://github.com/msys2/msys2-runtime and https://packages.msys2.org/base/msys2-runtime
`;

/** Compiles the server into `out`. */
async function compile(cache, out) {
  const work = join(cache, 'valkey-build');
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  mkdirSync(work, { recursive: true });
  const log = join(cache, 'valkey-build.log');
  writeFileSync(log, '');
  const source = await fetchPinned(pin.source.url, join(cache, pin.source.file), pin.source.sha256);
  const jobs = Math.max(1, Number(process.env.OFFERPATH_BUILD_JOBS ?? 2));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'licenses'), { recursive: true });
  const src = join(work, pin.source.dir);
  if (windows) {
    const home = await msysToolchain(cache, work, log);
    console.log(`[valkey] Compiling Valkey ${pin.version} (5 to 15 minutes; ${log})…`);
    // -D_GNU_SOURCE: dladdr and friends. The hiredis folder compiles with -Werror, and
    // Cygwin's ctype.h warns about char subscripts.
    const make = [...MAKE_ARGS, `-j${jobs}`, 'LDFLAGS=-static-libgcc'].join(' ');
    msys(
      home,
      `cd '${msysPath(work)}' && tar -xzf '${msysPath(source)}' && cd ${pin.source.dir} && ` +
        `make ${make} CFLAGS='-D_GNU_SOURCE -Wno-char-subscripts' && strip src/valkey-server.exe`,
      log,
    );
    cpSync(join(src, 'src', 'valkey-server.exe'), join(out, 'valkey-server.exe'));
    cpSync(join(home, 'usr', 'bin', 'msys-2.0.dll'), join(out, 'msys-2.0.dll'));
    const gcc = join(home, 'usr', 'share', 'licenses', 'gcc-libs');
    cpSync(join(gcc, 'COPYING3'), join(out, 'licenses', 'gpl-3.0.txt'));
  } else {
    console.log(`[valkey] Compiling Valkey ${pin.version} (${log})…`);
    execFileSync(TAR, ['-xzf', source, '-C', work], { stdio: 'inherit' });
    logged(log, 'make', [...MAKE_ARGS, `-j${jobs}`], { cwd: src });
    cpSync(join(src, 'src', 'valkey-server'), join(out, 'valkey-server'));
  }
  cpSync(join(src, 'COPYING'), join(out, 'licenses', 'valkey-COPYING.txt'));
  cpSync(join(src, 'deps', 'lua', 'COPYRIGHT'), join(out, 'licenses', 'lua-COPYRIGHT.txt'));
  cpSync(join(src, 'deps', 'hiredis', 'COPYING'), join(out, 'licenses', 'hiredis-COPYING.txt'));
  cpSync(
    join(src, 'deps', 'hdr_histogram', 'LICENSE.txt'),
    join(out, 'licenses', 'hdr_histogram-LICENSE.txt'),
  );
  cpSync(join(src, 'deps', 'fpconv', 'LICENSE.txt'), join(out, 'licenses', 'fpconv-LICENSE.txt'));
  writeFileSync(join(out, 'licenses', 'NOTICE.txt'), NOTICE + (windows ? NOTICE_WINDOWS : ''));
  writeFileSync(
    join(out, 'valkey.json'),
    JSON.stringify(
      { version: pin.version, platform, recipe: RECIPE, source: pin.source.sha256 },
      null,
      2,
    ) + '\n',
  );
  if (!process.env.OFFERPATH_KEEP_VALKEY_BUILD)
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/** Puts the server into `packData/valkey`. Returns what was built. */
export async function buildValkey({ packData }) {
  const cache = join(repoRoot(), '.cache', 'playground-packs');
  mkdirSync(cache, { recursive: true });
  const built = join(cache, `valkey-${pin.version}-${platform}`);
  const info = join(built, 'valkey.json');
  const kept = existsSync(info) ? JSON.parse(readFileSync(info, 'utf8')) : null;
  if (kept?.recipe !== RECIPE || kept?.source !== pin.source.sha256) await compile(cache, built);
  cpSync(built, join(packData, 'valkey'), { recursive: true });
  return { version: pin.version, platform };
}
