// The C++ plugin's dependency pack build step, run by
// scripts/playgrounds/build-packs.mjs inside the pack folder (after an empty
// `npm ci`: the plugin has no npm packages), with the pinned Node.
//
// It puts the compiler into pack-data/: the pinned Zig (used as clang 22,
// wasm-ld and ar), the C and C++ headers and the prebuilt libraries for wasm32-wasi
// (libc, and libc++, libc++abi and libunwind built with exceptions).
// The work is in scripts/playgrounds/c-toolchain/build-toolchain.mjs, shared
// with the C plugin; the flags come from this plugin's harness/toolchain.mjs.
/* eslint-disable no-console -- a build script */
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Whether this pack carries libc++ too (the C plugin's copy of this file says false). */
const CXX = true;

/** scripts/playgrounds/c-toolchain, found from the pack folder (.cache/playground-packs/stage/<id>). */
function toolchainScripts() {
  let dir = resolve(process.cwd());
  for (;;) {
    const candidate = join(dir, 'scripts', 'playgrounds', 'c-toolchain', 'build-toolchain.mjs');
    if (existsSync(candidate)) return candidate;
    const up = dirname(dir);
    if (up === dir) throw new Error('Could not find scripts/playgrounds/c-toolchain from ' + process.cwd());
    dir = up;
  }
}

const started = Date.now();
const { buildToolchain } = await import(pathToFileURL(toolchainScripts()).href);
const toolchain = await import(pathToFileURL(join(process.cwd(), 'harness', 'toolchain.mjs')).href);
const info = await buildToolchain({
  packData: join(process.cwd(), 'pack-data'),
  cxx: CXX,
  toolchain,
});
console.log(
  `[${CXX ? 'cpp' : 'c'} pack] Zig ${info.zig} (clang ${info.clang}), ${info.libraries.join(', ')}, in ${((Date.now() - started) / 1000).toFixed(0)} s`,
);
