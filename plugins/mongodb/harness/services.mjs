// Started once per Node helper and shared by every MongoDB run: one in-memory
// MongoDB, a one-node replica set so transactions work. Each run uses its own
// database and drops it at the end. The mongod binary comes with the
// dependency pack (pack-data/mongodb-binaries).
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { MONGODB_VERSION } from './version.mjs';

let server = null;

export async function start({ root }) {
  const binaries = path.join(root, 'pack-data', 'mongodb-binaries');
  const mongod = existsSync(binaries)
    ? readdirSync(binaries).find((f) => /^mongod(\.exe)?$/.test(f) || /^mongod-/.test(f))
    : undefined;
  process.env.MONGOMS_DOWNLOAD_DIR = binaries;
  process.env.MONGOMS_VERSION = MONGODB_VERSION;
  const binary = { version: MONGODB_VERSION };
  if (mongod) binary.systemBinary = path.join(binaries, mongod);
  const { MongoMemoryReplSet } = await import('mongodb-memory-server');
  server = await MongoMemoryReplSet.create({
    binary,
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  return { mongoUri: server.getUri() };
}

export async function stop() {
  try {
    await server?.stop();
  } catch {
    /* already gone */
  }
  server = null;
}
