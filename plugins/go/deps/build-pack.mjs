// The Go dependency pack's build step, run by scripts/playgrounds/build-packs.mjs
// inside the pack folder, with the pinned Node. It puts into pack-data/go/:
//
//   bin/     compile, link and vet, from the pinned Go release (harness/version.mjs)
//   plain/   the standard library, compiled (one .a file per package)
//   race/    the same, compiled for the race detector
//   LICENSE, PATENTS, NOTICE.txt, go.json (the version and the package lists)
//
// With the packages compiled here, a check needs neither the `go` command, nor
// the sources, nor a build cache: the harness calls compile and link directly.
//
// The race detector on Windows. `go build -race` asks for a C compiler there,
// only to link the detector's ready-made library (runtime/race/internal/amd64v1,
// ThreadSanitizer, part of the Go release). The library calls nothing but
// functions of Windows' own DLLs, so Go's linker can do it alone once it knows
// which DLL each one is in. So the pack has a small stand-in for the package
// runtime/cgo with that list (RACE_IMPORTS), and the runtime is compiled with
// one condition changed: the line that refuses to start a race build without
// cgo (it already lets macOS through, for the same reason). Everything else,
// the detector included, is Go's own. On Linux the official way is used: the
// detector needs libc there, so building the Linux pack needs a C compiler.
//
// The download is kept in .cache/playground-packs/ for the next build.
/* eslint-disable no-console -- a build script */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { GO_BUILDS, GO_VERSION, MODES } from './harness/version.mjs';

const platform = `${process.platform}-${process.arch}`;
const build = GO_BUILDS[platform];
if (!build) throw new Error(`No pinned Go for ${platform} in plugins/go/harness/version.mjs.`);
const WIN = process.platform === 'win32';
const EXE = WIN ? '.exe' : '';

const here = process.cwd();
// The stage is .cache/playground-packs/stage/go: keep the download beside it.
const cache = path.basename(path.dirname(here)) === 'stage' ? path.resolve(here, '..', '..') : here;
const out = path.join(here, 'pack-data', 'go');
const work = path.join(cache, `go-build-${GO_VERSION}-${platform}`);
const TAR = WIN
  ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
  : 'tar';

/** Public packages no lesson or interview exercise needs: left out to keep the pack small. */
const LEFT_OUT =
  /^(archive|debug|expvar|go|image|index|plugin)(\/|$)|^(compress\/(bzip2|lzw)|crypto\/(des|dsa|fips140|hpke|mldsa|mlkem|mlkem\/mlkemtest|rc4)|encoding\/(ascii85|asn1|gob)|html|html\/template|io\/ioutil|log\/syslog|math\/cmplx|net\/(mail|rpc|rpc\/jsonrpc|smtp)|net\/http\/(cgi|fcgi|pprof)|runtime\/(coverage|race)|testing\/(cryptotest|slogtest)|text\/scanner|time\/tzdata)$/;

/** What the race library imports, by DLL (`nm -u race_windows.syso`). */
const RACE_IMPORTS = {
  'kernel32.dll':
    'CloseHandle CreateDirectoryA CreateFileA GetCurrentProcess GetCurrentThreadId GetEnvironmentVariableA GetFileAttributesA GetLastError GetModuleFileNameW GetNativeSystemInfo GetProcessId GetStdHandle GetSystemInfo IsDebuggerPresent K32GetProcessMemoryInfo OutputDebugStringA QueryPerformanceCounter QueryPerformanceFrequency ReadFile Sleep TerminateProcess VirtualAlloc VirtualFree VirtualProtect VirtualQuery WideCharToMultiByte WriteFile',
  'api-ms-win-core-synch-l1-2-0.dll': 'WaitOnAddress WakeByAddressAll WakeByAddressSingle',
  'msvcrt.dll': '_errno exit memset',
};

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
    console.log(`[go pack] Downloading Go ${GO_VERSION} for ${platform}…`);
    const res = await fetch(build.url);
    if (!res.ok) throw new Error(`${build.url}: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${archive}.part`));
    renameSync(`${archive}.part`, archive);
  }
  const sum = await sha256File(archive);
  if (sum !== build.sha256) {
    rmSync(archive, { force: true });
    throw new Error(`Go download checksum mismatch: ${sum}, expected ${build.sha256}.`);
  }
  return archive;
}

const goroot = path.join(work, 'go');
const go = path.join(goroot, 'bin', `go${EXE}`);
const tool = (name) => path.join(goroot, 'pkg', 'tool', `${build.goos}_${build.goarch}`, name + EXE);

/** Nothing of this computer's own Go settings, folders or caches is used. */
const goEnv = (extra = {}) => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(GO|CGO)/i.test(k)) delete env[k];
  for (const d of ['cache', 'gopath', 'tmp']) mkdirSync(path.join(work, d), { recursive: true });
  return {
    ...env,
    GOROOT: goroot,
    GOCACHE: path.join(work, 'cache'),
    GOPATH: path.join(work, 'gopath'),
    GOTMPDIR: path.join(work, 'tmp'),
    GOENV: 'off',
    GOTOOLCHAIN: 'local',
    GOPROXY: 'off',
    GOTELEMETRY: 'off',
    CGO_ENABLED: '0',
    ...extra,
  };
};

/** The runtime's race.go without the "must use cgo" stop, as a `go build -overlay` file (Windows). */
function raceOverlay() {
  const file = path.join(goroot, 'src', 'runtime', 'race.go');
  const text = readFileSync(file, 'utf8');
  const from = 'if !iscgo && GOOS != "darwin" {';
  if (text.split(from).length !== 2)
    throw new Error('runtime/race.go has changed: look again at how a race build checks for cgo.');
  const patched = path.join(work, 'race.go');
  writeFileSync(patched, text.replace(from, 'if !iscgo && GOOS != "darwin" && GOOS != "windows" {'));
  const overlay = path.join(work, 'overlay.json');
  writeFileSync(overlay, JSON.stringify({ Replace: { [file]: patched } }));
  return overlay;
}

/** Removes a marker file from a compiled package (an `ar` archive). */
function dropMember(file, name) {
  const b = readFileSync(file);
  const keep = [b.subarray(0, 8)];
  for (let at = 8; at + 60 <= b.length; ) {
    const size = Number(b.toString('latin1', at + 48, at + 58));
    const end = at + 60 + size + (size & 1);
    if (b.toString('latin1', at, at + 16).trim() !== name) keep.push(b.subarray(at, end));
    at = end;
  }
  writeFileSync(file, Buffer.concat(keep));
}

/** Compiles the standard library one way and copies the packages. Returns their names. */
function library(mode) {
  const race = mode === 'race';
  // No debug information: the lab never starts a debugger, and it halves the size.
  const compiler = race && WIN ? '-gcflags=all=-race -dwarf=false' : '-gcflags=all=-dwarf=false';
  const flags = ['-trimpath', '-p', '2', compiler];
  let env = goEnv();
  if (race && WIN) flags.push('-tags=race', `-overlay=${raceOverlay()}`);
  else if (race) {
    flags.push('-race', '-tags=netgo,osusergo');
    env = goEnv({ CGO_ENABLED: '1' });
  }
  const run = (args) =>
    execFileSync(go, args, { cwd: work, env, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'inherit'] });
  const roots = run(['list', ...flags, 'std'])
    .split(/\r?\n/)
    .filter((p) => p && !/(^|\/)(internal|vendor)(\/|$)/.test(p) && !LEFT_OUT.test(p));
  // What the check library uses beside them (harness/go/lab).
  roots.push('internal/synctest');
  if (race) roots.push('runtime/race');
  console.log(`[go pack] Compiling ${roots.length} packages (${mode})…`);
  run(['build', ...flags, ...roots]);
  const list = run(['list', '-deps', '-export', '-f', '{{.ImportPath}}\t{{.Export}}', ...flags, ...roots]);
  const names = [];
  for (const line of list.split(/\r?\n/)) {
    const [name, file] = line.split('\t');
    if (!file) continue; // unsafe has no file
    const to = path.join(out, mode, `${name}.a`);
    mkdirSync(path.dirname(to), { recursive: true });
    copyFileSync(file, to);
    names.push(name);
  }
  if (race && WIN) {
    const file = path.join(work, '_cgo_import.go');
    writeFileSync(
      file,
      `// Where the race detector's library finds Windows' own functions (deps/build-pack.mjs).\npackage cgo\n\n` +
        Object.entries(RACE_IMPORTS)
          .flatMap(([dll, names]) => names.split(' ').map((n) => `//go:cgo_import_dynamic ${n} ${n} "${dll}"`))
          .join('\n') +
        '\n',
    );
    execFileSync(tool('compile'), ['-p', 'runtime/cgo', '-trimpath', work, '-o', path.join(out, mode, 'runtime', 'cgo.a'), file], { cwd: work, env, stdio: 'inherit' });
    names.push('runtime/cgo');
  } else if (race) dropMember(path.join(out, mode, 'runtime', 'race.a'), 'dynimportfail');
  return names.sort();
}

const started = Date.now();
const archive = await download();
if (!existsSync(go)) {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  execFileSync(TAR, ['-xf', archive, '-C', work], { stdio: 'inherit' });
}
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'bin'), { recursive: true });
for (const name of ['compile', 'link', 'vet']) copyFileSync(tool(name), path.join(out, 'bin', name + EXE));
const packages = Object.fromEntries(MODES.map((mode) => [mode, library(mode)]));
for (const name of ['LICENSE', 'PATENTS'])
  if (existsSync(path.join(goroot, name))) copyFileSync(path.join(goroot, name), path.join(out, name));
writeFileSync(
  path.join(out, 'NOTICE.txt'),
  `Go ${GO_VERSION}, from ${build.url} (sha256 ${build.sha256}), under the licence in LICENSE.\n` +
    `bin/ holds the release's own compile, link and vet. plain/ and race/ are its standard library, compiled by\n` +
    `Offerpath's build script with the release's own tools.\n` +
    (WIN
      ? `One line differs from the release, in race/runtime.a: a race build is allowed to start without cgo on Windows\n` +
        `(src/runtime/race.go, raceinit). race/runtime/cgo.a only names the Windows DLLs the race detector uses.\n`
      : ''),
);
writeFileSync(path.join(out, 'go.json'), JSON.stringify({ version: GO_VERSION, platform, packages }));
console.log(
  `[go pack] Go ${GO_VERSION}: tools ${mb(sizeOf(path.join(out, 'bin')))}, ${MODES.map((m) => `${m} library ${mb(sizeOf(path.join(out, m)))} (${packages[m].length} packages)`).join(', ')}, in ${((Date.now() - started) / 1000).toFixed(0)} s`,
);
