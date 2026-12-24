import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export default async function check(ctx, t) {
  const mod = await ctx.load(['gzipFile']);
  if (!mod) return;
  const text = Array.from({ length: 5000 }, (_, i) => `${i},order,${(i * 37) % 1000}`).join('\n');
  ctx.write('orders.csv', text);
  await ctx.timeout(Promise.resolve(mod.gzipFile(ctx.file('orders.csv'), ctx.file('orders.csv.gz'))), 5000, 'gzipFile never resolved.');
  let back = null;
  try { back = gunzipSync(readFileSync(ctx.file('orders.csv.gz'))).toString(); } catch { /* not gzip */ }
  t.ok(back === text, 'The output is the gzipped input', back === null ? 'orders.csv.gz is not valid gzip data, or it is missing.' : 'The unzipped output is not the same as the input.');
  const missing = await ctx.timeout(
    Promise.resolve().then(() => mod.gzipFile(ctx.file('nope.csv'), ctx.file('nope.csv.gz'))).then(() => null, (e) => e),
    3000,
    'With a missing source file, the promise never settled: the read error is lost. Chained pipe calls do not pass errors on.',
  ).catch((e) => { t.fail('A missing source rejects the promise', e.message); return undefined; });
  if (missing !== undefined) t.ok(missing && missing.code === 'ENOENT', 'A missing source rejects the promise (ENOENT)', 'It resolved even though the source file does not exist.');
  const src = ctx.code.replace(/\/\/.*$/gm, '');
  t.ok(!/readFile/.test(src), 'It streams (no readFile)', 'Do not read the whole file into memory: use a read stream.');
}
