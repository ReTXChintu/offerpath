import { Transform } from 'node:stream';

export function ndjson() {
  let rest = '';
  let lineNo = 0;
  const parse = (stream, line) => {
    lineNo += 1;
    if (!line.trim()) return null;
    try {
      stream.push(JSON.parse(line));
      return null;
    } catch {
      return new Error(`Bad JSON on line ${lineNo}`);
    }
  };
  return new Transform({
    readableObjectMode: true,
    transform(chunk, encoding, callback) {
      const parts = (rest + chunk.toString()).split('\n');
      rest = parts.pop();
      for (const line of parts) {
        const err = parse(this, line);
        if (err) return callback(err);
      }
      callback();
    },
    flush(callback) {
      callback(rest ? parse(this, rest) : null);
    },
  });
}
