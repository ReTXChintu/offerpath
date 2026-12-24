import { Transform } from 'node:stream';

export function lines() {
  return new Transform({
    readableObjectMode: true,
    transform(chunk, encoding, callback) {
      for (const line of chunk.toString().split('\n')) {
        if (line) this.push(line);
      }
      callback();
    },
  });
}
