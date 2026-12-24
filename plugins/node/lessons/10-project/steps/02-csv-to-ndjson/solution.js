import { createReadStream, createWriteStream } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

function lines() {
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
      if (rest.replace(/\r$/, '')) this.push(rest.replace(/\r$/, ''));
      callback();
    },
  });
}

export async function toNdjson(src, dest) {
  const counts = { written: 0, skipped: 0 };
  let header = true;
  const toJson = new Transform({
    writableObjectMode: true,
    transform(line, encoding, callback) {
      if (header) {
        header = false;
        return callback();
      }
      if (!line.trim()) return callback();
      const [date, category, amount, ...extra] = line.split(',');
      const value = Number(amount);
      if (extra.length || !category || amount === undefined || amount.trim() === '' || !Number.isFinite(value)) {
        counts.skipped += 1;
        return callback();
      }
      counts.written += 1;
      callback(null, JSON.stringify({ date, category, amountPaise: Math.round(value * 100) }) + '\n');
    },
  });
  await pipeline(createReadStream(src), lines(), toJson, createWriteStream(dest));
  return counts;
}
