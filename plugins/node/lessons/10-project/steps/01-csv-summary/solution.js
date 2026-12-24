import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

export async function summarize(path) {
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  const totals = {};
  let rows = 0;
  let badRows = 0;
  let header = true;
  for await (const line of rl) {
    if (header) {
      header = false;
      continue;
    }
    if (!line.trim()) continue;
    const fields = line.split(',');
    const amount = Number(fields[2]);
    if (fields.length !== 3 || !fields[1] || fields[2].trim() === '' || !Number.isFinite(amount)) {
      badRows += 1;
      continue;
    }
    rows += 1;
    totals[fields[1]] = (totals[fields[1]] ?? 0) + amount;
  }
  const byCategory = {};
  for (const [category, total] of Object.entries(totals))
    byCategory[category] = Math.round(total * 100) / 100;
  return { rows, badRows, byCategory };
}
