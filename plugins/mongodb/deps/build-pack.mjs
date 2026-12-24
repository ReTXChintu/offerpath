// The MongoDB dependency pack's build step, run by scripts/playgrounds/build-packs.mjs
// inside the pack folder after `npm ci`, with the pinned Node: it downloads the
// mongod binary of the pinned MongoDB version into pack-data/mongodb-binaries,
// so the first lesson needs no download on the learner's computer.
import fs from 'node:fs';
import path from 'node:path';

import { MONGODB_VERSION } from './harness/version.mjs';

const binaries = path.join(process.cwd(), 'pack-data', 'mongodb-binaries');
fs.mkdirSync(binaries, { recursive: true });
process.env.MONGOMS_DOWNLOAD_DIR = binaries;
process.env.MONGOMS_VERSION = MONGODB_VERSION;
const { MongoBinary } = await import('mongodb-memory-server');
const found = await MongoBinary.getPath({ version: MONGODB_VERSION });
const name = path.basename(found);
if (path.dirname(path.resolve(found)) !== path.resolve(binaries))
  fs.copyFileSync(found, path.join(binaries, name));
// Only the binary is needed: drop the download's leftovers.
for (const f of fs.readdirSync(binaries)) {
  if (f !== name) fs.rmSync(path.join(binaries, f), { recursive: true, force: true });
}
fs.writeFileSync(path.join(binaries, 'version.txt'), MONGODB_VERSION + '\n');
console.log(`[mongodb pack] mongod ${MONGODB_VERSION} in pack-data/mongodb-binaries/${name}`);
