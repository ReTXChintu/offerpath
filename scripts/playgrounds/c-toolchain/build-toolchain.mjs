// Builds the compiler part of the C and C++ plugins' dependency packs
// (docs/learn.md, "The C and C++ runner"). Called by plugins/c/deps/build-pack.mjs
// and plugins/cpp/deps/build-pack.mjs, which scripts/playgrounds/build-packs.mjs
// runs inside the pack folder with the pinned Node.
//
// 1. Downloads the pinned Zig (zig.json: version, url and sha256 from
//    ziglang.org) once into .cache/playground-packs/ and unpacks what a
//    WebAssembly build needs. Zig is used as a portable clang 22, wasm-ld and ar.
// 2. Lets Zig build its C library for wasm32-wasi once (wasi-libc, compiler-rt)
//    and keeps the results: crt1-command.o, libc.a, libzigc.a, libcompiler_rt.a.
// 3. Builds libc++, libc++abi and libunwind itself from the sources Zig ships,
//    with WebAssembly exceptions turned on. Zig's own libc++ for WASI is built
//    without exceptions, so `throw` would not link.
// 4. Copies the compiler, the headers and the libraries into pack-data/:
//      zig/zig(.exe)                 clang, wasm-ld, ar
//      sysroot/include/{clang,libc,musl}   and {c++,c++abi} for C++
//      sysroot/lib/*.a, crt1-command.o
//      licenses/                     Zig, LLVM (libc++, libc++abi, libunwind), wasi-libc, musl
//      toolchain.json                versions, for the harness's cache keys
//
// Steps 2 and 3 are kept in .cache/playground-packs/c-toolchain-<version>-<platform>/,
// so the second plugin's pack reuses them.
/* eslint-disable no-console -- a build script */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, 'zig.json'), 'utf8'));
const platform = `${process.platform}-${process.arch}`;

/** Bump when the flags or file lists below change, so cached libraries are rebuilt. */
const RECIPE = 3;

/** libc++'s source files for a build without threads or a file system (the list Zig compiles for WASI). */
const LIBCXX_SOURCES = [
  'algorithm.cpp',
  'any.cpp',
  'bind.cpp',
  'call_once.cpp',
  'charconv.cpp',
  'chrono.cpp',
  'error_category.cpp',
  'exception.cpp',
  'expected.cpp',
  'fstream.cpp',
  'functional.cpp',
  'hash.cpp',
  'ios.cpp',
  'ios.instantiations.cpp',
  'iostream.cpp',
  'locale.cpp',
  'memory.cpp',
  'memory_resource.cpp',
  'new.cpp',
  'new_handler.cpp',
  'new_helpers.cpp',
  'optional.cpp',
  'ostream.cpp',
  'print.cpp',
  'random.cpp',
  'random_shuffle.cpp',
  'regex.cpp',
  'ryu/d2fixed.cpp',
  'ryu/d2s.cpp',
  'ryu/f2s.cpp',
  'stdexcept.cpp',
  'string.cpp',
  'strstream.cpp',
  'system_error.cpp',
  'typeinfo.cpp',
  'valarray.cpp',
  'variant.cpp',
  'vector.cpp',
  'verbose_abort.cpp',
];

/** libc++abi with real exceptions: cxa_exception and cxa_personality instead of Zig's cxa_noexception. */
const LIBCXXABI_SOURCES = [
  'abort_message.cpp',
  'cxa_aux_runtime.cpp',
  'cxa_default_handlers.cpp',
  'cxa_demangle.cpp',
  'cxa_exception.cpp',
  'cxa_exception_storage.cpp',
  'cxa_guard.cpp',
  'cxa_handlers.cpp',
  'cxa_personality.cpp',
  'cxa_vector.cpp',
  'cxa_virtual.cpp',
  'fallback_malloc.cpp',
  'private_typeinfo.cpp',
  'stdlib_exception.cpp',
  'stdlib_new_delete.cpp',
  'stdlib_stdexcept.cpp',
  'stdlib_typeinfo.cpp',
];

/** The WebAssembly tag C++ exceptions are thrown with; the linker wants it defined once. */
const CPP_EXCEPTION_TAG = [
  '\t.text',
  '\t.tagtype\t__cpp_exception i32',
  '\t.globl\t__cpp_exception',
  '__cpp_exception:',
  '',
].join('\n');

/** Windows' own tar (bsdtar) reads zip files; Git Bash's GNU tar doesn't. */
const TAR =
  process.platform === 'win32'
    ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';

/** Parts of the Zig download a wasm32-wasi build never reads. */
const SKIP_ON_UNPACK = [
  '*/doc/*',
  '*/lib/libc/glibc/*',
  '*/lib/libc/mingw/*',
  '*/lib/libc/darwin/*',
  '*/lib/libc/freebsd/*',
  '*/lib/libc/netbsd/*',
  '*/lib/libc/openbsd/*',
  '*/lib/libc/include/*-linux-*',
  '*/lib/libc/include/*-freebsd-*',
  '*/lib/libc/include/*-netbsd-*',
  '*/lib/libc/include/*-openbsd-*',
  '*/lib/libc/include/*-windows-*',
  '*/lib/libc/include/*-darwin-*',
  '*/lib/libc/include/generic-glibc/*',
  '*/lib/libc/include/generic-freebsd/*',
  '*/lib/libc/include/generic-netbsd/*',
  '*/lib/libc/include/generic-openbsd/*',
  '*/lib/libtsan/*',
];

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

function findFile(dir, name) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      const hit = findFile(full, name);
      if (hit) return hit;
    } else if (entry === name) return full;
  }
  return null;
}

/** The pinned Zig, downloaded once, checked and unpacked. Returns its folder. */
async function pinnedZig(cache) {
  const build = pin.builds[platform];
  if (!build) throw new Error(`No pinned Zig for ${platform} in c-toolchain/zig.json.`);
  const dir = join(cache, `zig-${pin.version}-${platform}`);
  const home = join(dir, build.dir);
  if (existsSync(join(home, build.binary)) && existsSync(join(dir, 'unpacked'))) return home;
  const archive = join(cache, build.url.split('/').pop());
  if (!existsSync(archive)) {
    console.log(`[c toolchain] Downloading Zig ${pin.version} for ${platform}…`);
    const res = await fetch(build.url);
    if (!res.ok) throw new Error(`${build.url}: HTTP ${res.status}`);
    writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  }
  const sum = await sha256File(archive);
  if (sum !== build.sha256) {
    rmSync(archive, { force: true });
    throw new Error(`Zig download checksum mismatch: ${sum}, expected ${build.sha256}.`);
  }
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  console.log('[c toolchain] Unpacking Zig…');
  execFileSync(
    TAR,
    ['-xf', archive, '-C', dir, ...SKIP_ON_UNPACK.flatMap((p) => ['--exclude', p])],
    { stdio: 'inherit' },
  );
  writeFileSync(join(dir, 'unpacked'), `${pin.version}\n`);
  return home;
}

/** Runs commands a few at a time; throws with the output of the first that fails. */
async function runAll(zig, jobs, width = 2) {
  const queue = [...jobs];
  let failed = null;
  const one = (args) =>
    new Promise((done) => {
      const child = spawn(zig, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      let text = '';
      child.stdout.on('data', (d) => (text += d));
      child.stderr.on('data', (d) => (text += d));
      child.on('error', (e) => done({ code: 1, text: String(e) }));
      child.on('exit', (code) => done({ code, text }));
    });
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (queue.length && !failed) {
        const job = queue.shift();
        const r = await one(job.args);
        if (r.code !== 0) failed = new Error(`${job.label} failed:\n${r.text.slice(0, 4000)}`);
      }
    }),
  );
  if (failed) throw failed;
}

/**
 * Builds (or reuses) the libraries. Returns `{ zigHome, built }`: `built` holds
 * crt1-command.o, libc.a, libzigc.a, libcompiler_rt.a, libc++.a, libc++abi.a and libunwind.a.
 */
async function libraries(cache, toolchain) {
  const zigHome = await pinnedZig(cache);
  const zig = join(zigHome, pin.builds[platform].binary);
  const lib = join(zigHome, 'lib');
  const work = join(cache, `c-toolchain-${pin.version}-${platform}`);
  const built = join(work, 'lib');
  const stamp = join(work, 'done.json');
  const key = JSON.stringify({
    recipe: RECIPE,
    zig: pin.version,
    config: toolchain.LIBCXX_CONFIG,
    target: toolchain.TARGET_FLAGS,
  });
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === key) return { zigHome, built };

  rmSync(work, { recursive: true, force: true });
  mkdirSync(built, { recursive: true });
  const started = Date.now();

  // The C library, by Zig's own build of wasi-libc: one small program, then keep what it linked.
  console.log(
    '[c toolchain] Building the C library for wasm32-wasi (a few minutes the first time)…',
  );
  const boot = join(work, 'boot');
  mkdirSync(boot, { recursive: true });
  writeFileSync(
    join(boot, 'boot.c'),
    '#include <stdio.h>\nint main(void) { puts("ok"); return 0; }\n',
  );
  execFileSync(zig, ['cc', '-target', 'wasm32-wasi', 'boot.c', '-o', 'boot.wasm'], {
    cwd: boot,
    stdio: 'inherit',
    env: {
      ...process.env,
      ZIG_GLOBAL_CACHE_DIR: join(boot, 'global'),
      ZIG_LOCAL_CACHE_DIR: join(boot, 'local'),
    },
  });
  for (const name of ['crt1-command.o', 'libc.a', 'libzigc.a', 'libcompiler_rt.a']) {
    const file = findFile(join(boot, 'global'), name);
    if (!file) throw new Error(`Zig's build did not leave ${name} in its cache.`);
    cpSync(file, join(built, name));
  }
  rmSync(boot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

  // libc++, libc++abi and libunwind, with exceptions.
  console.log('[c toolchain] Building libc++ with exceptions…');
  const objects = join(work, 'obj');
  const cInclude = [
    '-isystem',
    join(lib, 'include'),
    '-isystem',
    join(lib, 'libc', 'include', 'wasm-wasi-musl'),
    '-isystem',
    join(lib, 'libc', 'include', 'generic-musl'),
  ];
  const common = [
    ...toolchain.TARGET_FLAGS,
    '-DNDEBUG',
    '-O2',
    '-fno-omit-frame-pointer',
    '-fno-stack-protector',
    '-ffunction-sections',
    '-fdata-sections',
    '-w',
  ];
  const cxxCommon = [
    ...common,
    '-nostdinc++',
    ...cInclude,
    ...toolchain.LIBCXX_CONFIG,
    ...toolchain.LIBCXX_QUIET,
    '-D_LIBCPP_BUILDING_LIBRARY',
    ...toolchain.EXCEPTION_FLAGS,
    '-fvisibility=hidden',
    '-fvisibility-inlines-hidden',
    '-std=c++23',
  ];
  const sets = {
    'libc++.a': LIBCXX_SOURCES.map((source) => ({
      source: join(lib, 'libcxx', 'src', source),
      flags: [
        ...cxxCommon,
        '-DLIBC_NAMESPACE=__llvm_libc_common_utils',
        '-DLIBCXX_BUILDING_LIBCXXABI',
        '-D_LIBCPP_HAS_NO_PRAGMA_SYSTEM_HEADER',
        '-faligned-allocation',
        '-I',
        join(lib, 'libcxx', 'include'),
        '-I',
        join(lib, 'libcxxabi', 'include'),
        '-I',
        join(lib, 'libcxx', 'src'),
        '-I',
        join(lib, 'libcxx', 'libc'),
      ],
    })),
    'libc++abi.a': LIBCXXABI_SOURCES.map((source) => ({
      source: join(lib, 'libcxxabi', 'src', source),
      flags: [
        ...cxxCommon,
        '-D_LIBCXXABI_BUILDING_LIBRARY',
        '-D_LIBCXXABI_HAS_NO_THREADS',
        '-fstrict-aliasing',
        '-I',
        join(lib, 'libcxxabi', 'include'),
        '-I',
        join(lib, 'libcxx', 'include'),
        '-I',
        join(lib, 'libcxx', 'src'),
      ],
    })),
    'libunwind.a': [
      {
        source: join(lib, 'libunwind', 'src', 'Unwind-wasm.c'),
        flags: [
          ...common,
          ...cInclude,
          ...toolchain.EXCEPTION_FLAGS,
          '-D_LIBUNWIND_HAS_NO_THREADS',
          '-D_LIBUNWIND_IS_NATIVE_ONLY',
          '-D_LIBUNWIND_HIDE_SYMBOLS',
          '-std=c11',
          '-I',
          join(lib, 'libunwind', 'include'),
          '-I',
          join(lib, 'libunwind', 'src'),
        ],
      },
    ],
  };
  // The exception tag, as a small assembly file next to libunwind.
  mkdirSync(join(objects, 'libunwind.a'), { recursive: true });
  const tag = join(objects, 'libunwind.a', 'cpp_exception_tag.s');
  writeFileSync(tag, CPP_EXCEPTION_TAG);
  sets['libunwind.a'].push({
    source: tag,
    flags: [
      '--no-default-config',
      '-target',
      'wasm32-unknown-wasip1-unknown',
      '-mexception-handling',
    ],
  });

  for (const [archive, sources] of Object.entries(sets)) {
    const dir = join(objects, archive);
    mkdirSync(dir, { recursive: true });
    const jobs = sources.map(({ source, flags }, i) => {
      if (!existsSync(source)) throw new Error(`${source} is not in this Zig version.`);
      const output = join(
        dir,
        `${i}-${source
          .split(/[\\/]/)
          .pop()
          .replace(/\.\w+$/, '')}.o`,
      );
      return { label: source, output, args: ['clang', source, ...flags, '-c', '-o', output] };
    });
    await runAll(zig, jobs);
    execFileSync(zig, ['ar', 'rcs', join(built, archive), ...jobs.map((j) => j.output)], {
      stdio: 'inherit',
    });
  }
  rmSync(objects, { recursive: true, force: true });
  writeFileSync(stamp, key);
  console.log(`[c toolchain] Libraries built in ${((Date.now() - started) / 1000).toFixed(0)} s.`);
  return { zigHome, built };
}

/**
 * Fills `packData` (the pack's pack-data/ folder). `cxx` adds libc++ and its
 * headers. `toolchain` is the harness's toolchain.mjs (the flags the checks use).
 */
export async function buildToolchain({ packData, cxx, toolchain }) {
  const cache = join(repoRoot(), '.cache', 'playground-packs');
  mkdirSync(cache, { recursive: true });
  const { zigHome, built } = await libraries(cache, toolchain);
  const build = pin.builds[platform];
  const lib = join(zigHome, 'lib');

  for (const name of ['zig', 'sysroot', 'licenses'])
    rmSync(join(packData, name), { recursive: true, force: true });
  mkdirSync(join(packData, 'zig'), { recursive: true });
  cpSync(join(zigHome, build.binary), join(packData, 'zig', build.binary));

  const include = join(packData, 'sysroot', 'include');
  const headers = [
    [join(lib, 'include'), join(include, 'clang')],
    [join(lib, 'libc', 'include', 'wasm-wasi-musl'), join(include, 'libc')],
    [join(lib, 'libc', 'include', 'generic-musl'), join(include, 'musl')],
    ...(cxx
      ? [
          [join(lib, 'libcxx', 'include'), join(include, 'c++')],
          [join(lib, 'libcxxabi', 'include'), join(include, 'c++abi')],
        ]
      : []),
  ];
  for (const [from, to] of headers) cpSync(from, to, { recursive: true });

  const libOut = join(packData, 'sysroot', 'lib');
  mkdirSync(libOut, { recursive: true });
  const libs = [
    'crt1-command.o',
    'libc.a',
    'libzigc.a',
    'libcompiler_rt.a',
    ...(cxx ? ['libc++.a', 'libc++abi.a', 'libunwind.a'] : []),
  ];
  for (const name of libs) cpSync(join(built, name), join(libOut, name));

  const licenses = join(packData, 'licenses');
  mkdirSync(licenses, { recursive: true });
  const licenseFiles = [
    [join(zigHome, 'LICENSE'), 'zig-LICENSE.txt'],
    [join(lib, 'libc', 'wasi', 'LICENSE'), 'wasi-libc-LICENSE.txt'],
    [join(lib, 'libc', 'musl', 'COPYRIGHT'), 'musl-COPYRIGHT.txt'],
    [join(lib, 'libcxx', 'LICENSE.TXT'), 'llvm-libcxx-LICENSE.txt'],
    ...(cxx
      ? [
          [join(lib, 'libcxxabi', 'LICENSE.TXT'), 'llvm-libcxxabi-LICENSE.txt'],
          [join(lib, 'libunwind', 'LICENSE.TXT'), 'llvm-libunwind-LICENSE.txt'],
        ]
      : []),
  ];
  for (const [from, name] of licenseFiles) if (existsSync(from)) cpSync(from, join(licenses, name));

  const info = {
    zig: pin.version,
    clang: pin.clang,
    target: 'wasm32-wasi',
    cxx: Boolean(cxx),
    recipe: RECIPE,
    libraries: libs,
  };
  writeFileSync(join(packData, 'toolchain.json'), JSON.stringify(info, null, 2) + '\n');
  return info;
}
