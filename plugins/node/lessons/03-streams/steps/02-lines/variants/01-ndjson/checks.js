import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

async function run(ctx, transform, chunks) {
  const out = [];
  try {
    await ctx.timeout(pipeline(Readable.from(chunks), transform, new Writable({
      objectMode: true,
      write(item, enc, cb) { out.push(item); cb(); },
    })), 3000, 'The stream never finished. Call the callback in transform and in flush.');
    return { out };
  } catch (error) {
    if (error.timeout) throw error;
    return { out, error };
  }
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['ndjson']);
  if (!mod) return;
  const one = await run(ctx, mod.ndjson(), ['{"id":1}\n{"id":2}\n']);
  t.equal(one.out, [{ id: 1 }, { id: 2 }], 'One chunk: two objects');
  const cut = await run(ctx, mod.ndjson(), ['{"id":1,"name":"As', 'ha"}\n{"id"', ':2}\n']);
  t.equal(cut.out, [{ id: 1, name: 'Asha' }, { id: 2 }], 'An object cut between chunks comes out whole',
    cut.error ? 'Parsing failed on a half line. Keep the unfinished end of each chunk and join it with the next chunk.' : undefined);
  const last = await run(ctx, mod.ndjson(), ['{"a":1}\n\n{"b":2}']);
  t.equal(last.out, [{ a: 1 }, { b: 2 }], 'Empty lines are skipped and the last line needs no \\n');
  const bad = await run(ctx, mod.ndjson(), ['{"a":1}\n{oops}\n{"c":3}\n']);
  t.equal(bad.error?.message, 'Bad JSON on line 2', 'Bad JSON fails the stream with "Bad JSON on line 2"',
    bad.error ? `It failed with "${bad.error.message}". Catch the parse error and pass your own Error to the callback.` : 'Bad JSON did not fail the stream.');
}
