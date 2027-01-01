// The Linux plugin's dependency pack build step, run by
// scripts/playgrounds/build-packs.mjs inside the pack folder after `npm ci`,
// with the pinned Node: it builds the machine (scripts/playgrounds/linux-vm)
// into pack-data/machine/ and leaves only v86's two needed files in node_modules/.
/* eslint-disable no-console -- a build script */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** scripts/playgrounds/linux-vm, found from the pack folder (.cache/playground-packs/stage/linux). */
function buildScript() {
  let dir = resolve(process.cwd());
  for (;;) {
    const candidate = join(dir, 'scripts', 'playgrounds', 'linux-vm', 'build-vm.mjs');
    if (existsSync(candidate)) return candidate;
    const up = dirname(dir);
    if (up === dir) throw new Error('Could not find scripts/playgrounds/linux-vm from ' + process.cwd());
    dir = up;
  }
}

const started = Date.now();
const v86 = join(process.cwd(), 'node_modules', 'v86');
const { buildMachine, writeMachine } = await import(pathToFileURL(buildScript()).href);
writeMachine(await buildMachine({ v86, verbose: true }), join(process.cwd(), 'pack-data', 'machine'));
for (const name of readdirSync(join(v86, 'build')))
  if (!['libv86.mjs', 'v86.wasm'].includes(name)) rmSync(join(v86, 'build', name));
console.log(`[linux pack] the machine is in pack-data/machine, in ${((Date.now() - started) / 1000).toFixed(0)} s`);
process.exit(0);
