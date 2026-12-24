import { readFile } from 'node:fs/promises';

export async function summarize(path) {
  const text = await readFile(path, 'utf8');
  const byCategory = {};
  let rows = 0;
  for (const line of text.split('\n').slice(1)) {
    const [, category, amount] = line.split(',');
    byCategory[category] = (byCategory[category] ?? 0) + Number(amount);
    rows += 1;
  }
  return { rows, badRows: 0, byCategory };
}
