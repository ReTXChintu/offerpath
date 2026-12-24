import { Transform } from 'node:stream';

export function ndjson() {
  return new Transform({
    readableObjectMode: true,
    transform(chunk, encoding, callback) {
      for (const line of chunk.toString().split('\n')) {
        if (line.trim()) this.push(JSON.parse(line));
      }
      callback();
    },
  });
}
