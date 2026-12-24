import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

async function run(ctx, transform, chunks) {
  const out = [];
  await ctx.timeout(pipeline(Readable.from(chunks), transform, new Writable({
    objectMode: true,
    write(item, enc, cb) { out.push(item); cb(); },
  })), 3000, 'The stream never finished. Call the callback in transform and in flush.');
  return out;
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['lines']);
  if (!mod) return;
  t.equal(await run(ctx, mod.lines(), ['a\nb\nc\n']), ['a', 'b', 'c'], 'One chunk: three lines');
  const cut = await run(ctx, mod.lines(), ['id,name\n1,Asha\n2,Ra', 'vi\n3,Meera\n']);
  t.equal(cut, ['id,name', '1,Asha', '2,Ravi', '3,Meera'], 'A line cut between two chunks comes out whole',
    cut.includes('2,Ra') ? '"2,Ra" and "vi" came out as two lines. Keep the unfinished end of each chunk and join it with the next chunk.' : undefined);
  const tiny = await run(ctx, mod.lines(), 'ab\ncd\nef'.split(''));
  t.equal(tiny, ['ab', 'cd', 'ef'], 'Works with one-character chunks, and pushes a last line without \\n',
    tiny.length && !tiny.includes('ef') ? 'The last line has no \\n after it. Push the leftover in flush.' : undefined);
  t.equal(await run(ctx, mod.lines(), ['one\r\ntwo\r', '\nthree']), ['one', 'two', 'three'], 'Windows line endings (\\r\\n) are handled');
  t.equal(await run(ctx, mod.lines(), ['x\n\ny\n']), ['x', '', 'y'], 'An empty line in the middle stays (only the final \\n gives no item)');
}
