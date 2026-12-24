import { createWriteStream, existsSync } from 'node:fs';
import { once } from 'node:events';

export default async function check(ctx, t) {
  const mod = await ctx.load(['toNdjson']);
  if (!mod) return;
  const run = (src, dest) => ctx.timeout(Promise.resolve().then(() => mod.toNdjson(ctx.file(src), ctx.file(dest))).then((value) => ({ value }), (error) => ({ error })), 8000, 'toNdjson never resolved.');

  ctx.write('small.csv', 'date,category,amount\n2026-01-02,food,125.50\n\n2026-01-02,travel,980\r\n2026-01-03,food,abc\n2026-01-03,rent,1.15\n2026-01-04,,10');
  const s = await run('small.csv', 'small.ndjson');
  if (s.error) return t.fail('A small file is converted', `It failed: ${ctx.describe(s.error)}`);
  t.equal(s.value, { written: 3, skipped: 2 }, 'It resolves with { written: 3, skipped: 2 }');
  const lines = existsSync(ctx.file('small.ndjson')) ? ctx.read('small.ndjson').split('\n').filter(Boolean) : [];
  let objects = null;
  try { objects = lines.map((l) => JSON.parse(l)); } catch { /* not NDJSON */ }
  t.ok(objects !== null, 'Every output line is one JSON object', 'Some output lines are not valid JSON. Write one JSON.stringify result per line, ending with a newline.');
  t.equal(objects, [
    { date: '2026-01-02', category: 'food', amountPaise: 12550 },
    { date: '2026-01-02', category: 'travel', amountPaise: 98000 },
    { date: '2026-01-03', category: 'rent', amountPaise: 115 },
  ], 'Good rows become {date, category, amountPaise}; 1.15 becomes 115 paise',
    objects?.some((o) => o.amountPaise === 114.99999999999999) ? '1.15 * 100 is 114.99999999999999 in floating point: round it.' : undefined);

  const out = createWriteStream(ctx.file('big.csv'));
  out.write('date,category,amount\n');
  for (let i = 0; i < 50000; i++) {
    if (!out.write(`2026-03-01,c${i % 7},${(i % 500) / 4}\n`)) await once(out, 'drain');
  }
  out.end();
  await once(out, 'finish');
  const b = await run('big.csv', 'big.ndjson');
  t.equal(b.value, { written: 50000, skipped: 0 }, 'A 50 000-row file: 50 000 lines written');
  const bigLines = existsSync(ctx.file('big.ndjson')) ? ctx.read('big.ndjson').split('\n').filter(Boolean) : [];
  t.equal(bigLines.length, 50000, 'The output file has every line when the promise resolves');

  const missing = await run('nope.csv', 'nope.ndjson');
  t.ok(missing.error && missing.error.code === 'ENOENT', 'A missing source rejects', 'toNdjson did not reject for a missing source file.');
  const code = ctx.code.replace(/\/\/.*$/gm, '');
  t.ok(!/readFile|writeFile/.test(code), 'It streams end to end (no readFile or writeFile)', 'Stream both sides: a read stream in, a write stream out, joined with pipeline.');
}
