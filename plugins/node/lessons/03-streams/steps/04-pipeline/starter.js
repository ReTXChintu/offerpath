import { createReadStream, createWriteStream } from 'node:fs';
import { createGzip } from 'node:zlib';

export function gzipFile(src, dest) {
  return new Promise((resolve) => {
    const out = createWriteStream(dest);
    createReadStream(src).pipe(createGzip()).pipe(out);
    out.on('finish', resolve);
  });
}
