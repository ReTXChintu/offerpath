import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

async function run(transform, input) {
  let out = '';
  await pipeline(Readable.from(input), transform, new Writable({
    write(chunk, enc, cb) { out += chunk.toString(); cb(); },
  }));
  return out;
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['upper']);
  if (!mod) return;
  const s = mod.upper();
  t.ok(s instanceof Transform, 'upper() returns a Transform stream', 'Return a new Transform from node:stream.');
  if (!(s instanceof Transform)) return;
  const text = await ctx.timeout(run(s, ['hello ', 'stream', 's!']), 3000, 'The stream never finished. Does the transform call its callback for every chunk?');
  t.equal(text, 'HELLO STREAMS!', 'String chunks come out in upper case');
  const fromBuffers = await ctx.timeout(run(mod.upper(), [Buffer.from('node '), Buffer.from('22')]), 3000, 'The stream never finished.');
  t.equal(fromBuffers, 'NODE 22', 'Buffer chunks come out in upper case too');
  t.ok(mod.upper() !== mod.upper(), 'Each call makes a new stream', 'A stream can be used only once: create a new one on every call.');
}
