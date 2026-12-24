import { Transform } from 'node:stream';

export function upper() {
  return new Transform({
    transform(chunk, encoding, callback) {
      // TODO: push the chunk in upper case
      callback(null, chunk);
    },
  });
}
