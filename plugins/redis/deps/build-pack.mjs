// The Redis plugin's dependency pack build step, run by
// scripts/playgrounds/build-packs.mjs inside the pack folder after `npm ci`,
// with the pinned Node: it puts the server into pack-data/valkey/. The work is
// in scripts/playgrounds/valkey/build-valkey.mjs (Valkey from official source).
/* eslint-disable no-console -- a build script */
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** scripts/playgrounds/valkey, found from the pack folder (.cache/playground-packs/stage/redis). */
function buildScript() {
  let dir = resolve(process.cwd());
  for (;;) {
    const candidate = join(dir, 'scripts', 'playgrounds', 'valkey', 'build-valkey.mjs');
    if (existsSync(candidate)) return candidate;
    const up = dirname(dir);
    if (up === dir) throw new Error('Could not find scripts/playgrounds/valkey from ' + process.cwd());
    dir = up;
  }
}

const started = Date.now();
const { buildValkey } = await import(pathToFileURL(buildScript()).href);
const { version } = await buildValkey({ packData: join(process.cwd(), 'pack-data') });
console.log(
  `[redis pack] Valkey ${version} in pack-data/valkey, in ${((Date.now() - started) / 1000).toFixed(0)} s`,
);
