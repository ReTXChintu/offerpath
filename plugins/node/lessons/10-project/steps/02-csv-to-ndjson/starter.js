import { readFile, writeFile } from 'node:fs/promises';

export async function toNdjson(src, dest) {
  const lines = (await readFile(src, 'utf8')).split('\n').slice(1);
  const out = lines.map((line) => {
    const [date, category, amount] = line.split(',');
    return JSON.stringify({ date, category, amountPaise: Number(amount) * 100 });
  });
  await writeFile(dest, out.join('\n'));
  return { written: out.length, skipped: 0 };
}
