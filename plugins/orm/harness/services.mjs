// Started once per Node helper and shared by every ORM run: one in-memory
// MongoDB (a 1-node replica set, so transactions work). Each run uses its
// own database name and drops it. The mongod binary comes with the
// dependency pack (pack-data/mongodb-binaries).
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

let server = null;

export async function start({ root }) {
  const binaries = path.join(root, 'pack-data', 'mongodb-binaries');
  const mongod = existsSync(binaries)
    ? readdirSync(binaries).find((f) => /^mongod/.test(f))
    : undefined;
  if (mongod) process.env.MONGOMS_SYSTEM_BINARY = path.join(binaries, mongod);
  process.env.MONGOMS_DOWNLOAD_DIR = binaries;
  const { MongoMemoryReplSet } = await import('mongodb-memory-server');
  server = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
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
