import { once } from 'node:events';

export async function writeMany(stream, count) {
  for (let i = 0; i < count; i++) {
    if (!stream.write(`line ${i}\n`)) await once(stream, 'drain');
  }
  stream.end();
  await once(stream, 'finish');
}
