// The C and C++ plugins' compiler, shared by the check harness
// (harness/index.mjs) and the pack's build step (scripts/playgrounds/c-toolchain).
//
// The compiler is the pinned Zig download in the plugin's pack
// (pack-data/zig/zig): one program that is clang 22 (`zig clang`), the
// WebAssembly linker (`zig wasm-ld`) and `ar`. Zig's own build system and
// cache are not used: the pack ships the headers and prebuilt libraries
// (pack-data/sysroot), so a check is one clang run and one link.
//
// Learner code is compiled to wasm32-wasi and run in Node (harness/worker.mjs),
// never as a native program: it can't reach files, the network or other
// processes, and its memory and time are limited.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const ZIG_BINARY = process.platform === 'win32' ? 'zig.exe' : 'zig';

/** Where the pack's files are, from the plugin's root folder. */
export function toolchainPaths(root) {
  const packData = join(root, 'pack-data');
  const sysroot = join(packData, 'sysroot');
  return {
    packData,
    zig: join(packData, 'zig', ZIG_BINARY),
    include: {
      clang: join(sysroot, 'include', 'clang'),
      libc: join(sysroot, 'include', 'libc'),
      musl: join(sysroot, 'include', 'musl'),
      cxx: join(sysroot, 'include', 'c++'),
      cxxabi: join(sysroot, 'include', 'c++abi'),
    },
    lib: join(sysroot, 'lib'),
    info: join(packData, 'toolchain.json'),
  };
}

export const hasToolchain = (root) => existsSync(toolchainPaths(root).zig);

/** The target every file is compiled for: 32-bit WebAssembly with WASI, Zig's default CPU features. */
export const TARGET_FLAGS = [
  '--no-default-config',
  '-target',
  'wasm32-unknown-wasip1-unknown',
  '-mcpu=lime1',
  '-fno-PIC',
  '-fno-lto',
  '-fhosted',
  '-nostdinc',
  '-fno-spell-checking',
];

/** libc++'s configuration: the same for the library and for every file that includes it. */
export const LIBCXX_CONFIG = [
  '-D_LIBCPP_ABI_VERSION=1',
  '-D_LIBCPP_ABI_NAMESPACE=__1',
  '-D_LIBCPP_HAS_THREADS=0',
  '-D_LIBCPP_HAS_MONOTONIC_CLOCK',
  '-D_LIBCPP_HAS_TERMINAL',
  '-D_LIBCPP_HAS_MUSL_LIBC=1',
  '-D_LIBCXXABI_DISABLE_VISIBILITY_ANNOTATIONS',
  '-D_LIBCPP_DISABLE_VISIBILITY_ANNOTATIONS',
  '-D_LIBCPP_HAS_VENDOR_AVAILABILITY_ANNOTATIONS=0',
  '-D_LIBCPP_HAS_FILESYSTEM=0',
  '-D_LIBCPP_HAS_RANDOM_DEVICE',
  '-D_LIBCPP_HAS_LOCALIZATION',
  '-D_LIBCPP_HAS_UNICODE',
  '-D_LIBCPP_HAS_WIDE_CHARACTERS',
  '-D_LIBCPP_HAS_NO_STD_MODULES',
  '-D_LIBCPP_PSTL_BACKEND_SERIAL',
  // Iterators of vector, string, array, span and string_view know their range,
  // so `*v.end()` or `it + 10` past the end is caught in the learner's code.
  '-D_LIBCPP_ABI_BOUNDED_ITERATORS',
  '-D_LIBCPP_ABI_BOUNDED_ITERATORS_IN_STRING',
  '-D_LIBCPP_ABI_BOUNDED_ITERATORS_IN_VECTOR',
  '-D_LIBCPP_ABI_BOUNDED_ITERATORS_IN_STD_ARRAY',
];

/** The library itself is built without libc++'s assertions; a file may turn them on for its own code. */
export const LIBCXX_QUIET = [
  '-D_LIBCPP_HARDENING_MODE_DEFAULT=_LIBCPP_HARDENING_MODE_NONE',
  '-D_LIBCPP_ASSERTION_SEMANTIC_DEFAULT=_LIBCPP_ASSERTION_SEMANTIC_IGNORE',
];

/**
 * The learner's code and the checks: every index, front(), back(), iterator
 * and comparator is checked, and a failed check ends the run with its message.
 */
export const LIBCXX_CHECKED = [
  '-D_LIBCPP_HARDENING_MODE_DEFAULT=_LIBCPP_HARDENING_MODE_NONE',
  '-D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_DEBUG',
  '-D_LIBCPP_ASSERTION_SEMANTIC_DEFAULT=_LIBCPP_ASSERTION_SEMANTIC_ENFORCE',
];

/** C++ exceptions as WebAssembly exceptions (Node 22 runs them). */
export const EXCEPTION_FLAGS = ['-fwasm-exceptions'];

/** Header search paths, C++ first (libc++ wraps the C headers). */
export function includeFlags(paths, lang) {
  const flags = [];
  if (lang === 'cpp')
    flags.push('-nostdinc++', '-isystem', paths.include.cxx, '-isystem', paths.include.cxxabi);
  flags.push(
    '-isystem',
    paths.include.clang,
    '-isystem',
    paths.include.libc,
    '-isystem',
    paths.include.musl,
  );
  return flags;
}

/**
 * Undefined behaviour is checked while the code runs: signed overflow, a bad
 * shift, division by zero, a null or misaligned pointer, an index outside a
 * declared array, a missing return. The handlers are in rt/lab_rt.c and say
 * the line. (`vptr` and `function` need runtime type information the runtime doesn't read.)
 */
export const SANITIZE_FLAGS = [
  '-fsanitize=undefined',
  '-fno-sanitize=vptr',
  '-fno-sanitize=function',
  '-fno-sanitize-recover=all',
  '-fstack-protector-strong',
];

export const WARNING_FLAGS = [
  '-Wall',
  '-Wextra',
  '-Wno-unused-parameter',
  '-Wno-unused-function',
  '-Wno-unused-variable',
  '-Wno-unused-but-set-variable',
  '-Wno-missing-field-initializers',
  '-Wno-sign-compare',
  '-Wno-gnu-zero-variadic-macro-arguments',
  '-Wno-c23-extensions',
  '-Wno-c++26-extensions',
  '-fno-color-diagnostics',
  '-fno-diagnostics-fixit-info',
  '-fdiagnostics-show-note-include-stack',
  '-ferror-limit=8',
];

/**
 * `zig clang` arguments to compile one file to an object.
 * `lang` is 'c' or 'cpp'; `std` the language standard (c17, c++20).
 */
export function compileArgs({ root, lang, std, source, output, include = [], flags = [] }) {
  const paths = toolchainPaths(root);
  return [
    'clang',
    source,
    ...TARGET_FLAGS,
    ...includeFlags(paths, lang),
    ...(lang === 'cpp'
      ? [...LIBCXX_CONFIG, ...LIBCXX_CHECKED, ...EXCEPTION_FLAGS]
      : []),
    `-std=${std ?? (lang === 'cpp' ? 'c++20' : 'c17')}`,
    '-O0',
    '-fno-omit-frame-pointer',
    ...SANITIZE_FLAGS,
    // Keep calls to the wrapped functions as calls, so the checked versions run.
    ...WRAPPED.map((name) => `-fno-builtin-${name}`),
    ...WARNING_FLAGS,
    ...include.flatMap((dir) => ['-I', dir]),
    ...flags,
    '-c',
    '-o',
    output,
  ];
}

/** The libraries a program links, in order. */
export function libraries(root, lang) {
  const { lib } = toolchainPaths(root);
  return [
    ...(lang === 'cpp'
      ? [join(lib, 'libc++.a'), join(lib, 'libc++abi.a'), join(lib, 'libunwind.a')]
      : []),
    join(lib, 'libc.a'),
    join(lib, 'libzigc.a'),
    join(lib, 'libcompiler_rt.a'),
  ];
}

/** Functions the runtime puts its own checked version in front of (rt/lab_rt.c). */
export const WRAPPED = [
  'strlen',
  'strcpy',
  'strncpy',
  'strcat',
  'strncat',
  'strcmp',
  'strncmp',
  'strchr',
  'strrchr',
  'strstr',
  'memcpy',
  'memmove',
  'memset',
  'memcmp',
];

/** The most memory a check may use: 128 MB (in 64 KiB WebAssembly pages). */
export const MAX_MEMORY_BYTES = 128 * 1024 * 1024;
export const STACK_BYTES = 1024 * 1024;

/** `zig wasm-ld` arguments to link objects into a program. */
export function linkArgs({ root, lang, objects, output }) {
  const { lib } = toolchainPaths(root);
  return [
    'wasm-ld',
    '--error-limit=0',
    '--export-memory',
    '--stack-first',
    '--entry',
    '_start',
    '-z',
    `stack-size=${STACK_BYTES}`,
    `--max-memory=${MAX_MEMORY_BYTES}`,
    '--build-id=none',
    '--export=__stack_pointer',
    '--export=__heap_base',
    ...WRAPPED.map((name) => `--wrap=${name}`),
    '-o',
    output,
    join(lib, 'crt1-command.o'),
    ...objects,
    ...libraries(root, lang),
  ];
}
