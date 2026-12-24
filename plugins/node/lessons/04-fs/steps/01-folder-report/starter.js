import { readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

export async function folderReport(dir) {
  const report = { files: 0, bytes: 0, byExt: {} };
  for (const name of readdirSync(dir)) {
    const size = statSync(join(dir, name)).size;
    report.files += 1;
    report.bytes += size;
    const ext = extname(name);
    report.byExt[ext] = (report.byExt[ext] ?? 0) + 1;
  }
  return report;
}
