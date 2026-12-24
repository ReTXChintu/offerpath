import { readdir, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';

async function walk(dir, report) {
  const entries = await readdir(dir, { withFileTypes: true });
  await Promise.all(
    entries.map(async (entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return walk(full, report);
      if (!entry.isFile()) return;
      const { size } = await stat(full);
      const ext = extname(entry.name);
      report.files += 1;
      report.bytes += size;
      report.byExt[ext] = (report.byExt[ext] ?? 0) + 1;
    }),
  );
}

export async function folderReport(dir) {
  const report = { files: 0, bytes: 0, byExt: {} };
  try {
    await walk(dir, report);
  } catch (err) {
    if (err.code === 'ENOENT') return { files: 0, bytes: 0, byExt: {} };
    throw err;
  }
  return report;
}
