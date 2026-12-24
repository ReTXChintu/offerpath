import { Transform } from 'node:stream';

export function lines() {
  let rest = '';
  return new Transform({
    readableObjectMode: true,
    transform(chunk, encoding, callback) {
      const parts = (rest + chunk.toString()).split('\n');
      rest = parts.pop();
      for (const line of parts) this.push(line.replace(/\r$/, ''));
      callback();
    },
    flush(callback) {
      const last = rest.replace(/\r$/, '');
      if (last) this.push(last);
      callback();
    },
  });
}
