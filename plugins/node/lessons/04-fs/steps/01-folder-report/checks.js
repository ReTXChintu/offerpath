export default async function check(ctx, t) {
  const mod = await ctx.load(['folderReport']);
  if (!mod) return;
  ctx.write('data/a.json', '{"a":1}');
  ctx.write('data/b.csv', 'x,y\n1,2\n');
  ctx.write('data/README', 'hello');
  ctx.write('data/nested/c.json', '[1,2,3]');
  ctx.write('data/nested/deeper/d.txt', 'deep');
  const r = await ctx.timeout(Promise.resolve(mod.folderReport(ctx.file('data'))), 3000, 'folderReport never resolved.');
  t.equal(r?.files, 5, 'It counts the files in subfolders too',
    r?.files === 3 || r?.files === 4 ? 'Only the top folder was counted (or a folder was counted as a file). Go into each subfolder.' : undefined);
  t.equal(r?.bytes, 7 + 8 + 5 + 7 + 4, 'bytes is the total size of every file');
  t.equal(r?.byExt, { '.json': 2, '.csv': 1, '': 1, '.txt': 1 }, 'byExt counts files per extension');
  const none = await Promise.resolve().then(() => mod.folderReport(ctx.file('missing'))).then((v) => v, (e) => e);
  t.equal(none, { files: 0, bytes: 0, byExt: {} }, 'A missing folder gives an empty report',
    none instanceof Error ? `It rejected with ${none.code ?? none.message}. Catch ENOENT and return the empty report.` : undefined);
  const notDir = await Promise.resolve().then(() => mod.folderReport(ctx.file('data/a.json'))).then(() => null, (e) => e);
  t.ok(notDir instanceof Error, 'Other errors (a file instead of a folder) still reject',
    'Passing a file did not reject. Only ENOENT should be swallowed; rethrow every other error.');
  const code = ctx.code.replace(/\/\/.*$/gm, '');
  t.ok(!/Sync\s*\(/.test(code), 'No sync fs calls', 'Use the promise functions from fs/promises; the Sync functions block the event loop.');
}
