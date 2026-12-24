import { createWriteStream } from 'node:fs';
import { once } from 'node:events';

const round = (x) => Math.round(x * 100) / 100;

export default async function check(ctx, t) {
  const mod = await ctx.load(['summarize']);
  if (!mod) return;
  const run = (name) => ctx.timeout(Promise.resolve().then(() => mod.summarize(ctx.file(name))).then((value) => ({ value }), (error) => ({ error })), 8000, 'summarize never resolved.');

  ctx.write('small.csv', 'date,category,amount\n2026-01-02,food,125.50\n\n2026-01-02,travel,980\r\n2026-01-03,food,abc\n2026-01-04,,10\n2026-01-04,rent,5,extra\n2026-01-05,food,0.10\n2026-01-05,food,0.20');
  const s = await run('small.csv');
  if (s.error) return t.fail('A small file is summarised', `It failed: ${ctx.describe(s.error)}`);
  t.equal(s.value?.rows, 4, 'rows counts only good rows (4)', s.value?.rows > 4 ? 'Bad rows, the header or empty lines were counted as rows.' : undefined);
  t.equal(s.value?.badRows, 3, 'badRows counts the 3 bad rows (bad amount, empty category, 4 fields)');
  t.equal(s.value?.byCategory, { food: 125.8, travel: 980 }, 'byCategory sums good rows, rounded to 2 decimals (0.10 + 0.20 is 0.3, not 0.30000000000000004)');

  const out = createWriteStream(ctx.file('big.csv'));
  out.write('date,category,amount\n');
  const expect = {};
  let bad = 0;
  for (let i = 0; i < 60000; i++) {
    const cat = ['food', 'travel', 'rent', 'software'][i % 4];
    const amt = (i % 1000) / 4;
    const line = i % 997 === 0 ? `2026-02-01,${cat},n/a\n` : `2026-02-01,${cat},${amt}\n`;
    if (i % 997 === 0) bad += 1; else expect[cat] = (expect[cat] ?? 0) + amt;
    if (!out.write(line)) await once(out, 'drain');
  }
  out.end();
  await once(out, 'finish');
  for (const k of Object.keys(expect)) expect[k] = round(expect[k]);
  const b = await run('big.csv');
  t.equal(b.value && [b.value.rows, b.value.badRows], [60000 - bad, bad], 'A 60 000-row file: the right row and bad-row counts');
  t.equal(b.value?.byCategory, expect, 'A 60 000-row file: the right totals');

  const missing = await run('nope.csv');
  t.ok(missing.error && missing.error.code === 'ENOENT', 'A missing file rejects', 'summarize did not reject for a missing file.');
  const code = ctx.code.replace(/\/\/.*$/gm, '');
  t.ok(!/readFile/.test(code), 'It streams the file (no readFile)', 'Do not read the whole file into memory: stream it line by line.');
}
