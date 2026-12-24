import { once } from 'node:events';

export async function writeJsonLines(stream, items) {
  for (const item of items) {
    if (!stream.write(JSON.stringify(item) + '\n')) await once(stream, 'drain');
  }
  stream.end();
  await once(stream, 'finish');
}
