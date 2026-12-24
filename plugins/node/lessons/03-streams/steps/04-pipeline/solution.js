import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

export function gzipFile(src, dest) {
  return pipeline(createReadStream(src), createGzip(), createWriteStream(dest));
}
