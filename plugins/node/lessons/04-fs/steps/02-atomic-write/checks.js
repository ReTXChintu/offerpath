import { existsSync, readdirSync, readFileSync, watch } from 'node:fs';

export default async function check(ctx, t) {
  const mod = await ctx.load(['saveJson']);
  if (!mod) return;
  const target = ctx.file('store/settings/app.json');
  const r = await Promise.resolve().then(() => mod.saveJson(target, { theme: 'dark', size: 2 })).then(() => null, (e) => e);
  if (r) return t.fail('It writes into a folder that does not exist yet', `It failed: ${ctx.describe(r)}. Create the folder first.`);
  t.pass('It writes into a folder that does not exist yet');
  t.equal(readFileSync(target, 'utf8'), '{\n  "theme": "dark",\n  "size": 2\n}\n', 'The file has pretty JSON (2 spaces) and a final newline');
  const names = [];
  const watcher = watch(ctx.file('store/settings'), (event, name) => { if (name) names.push(name); });
  await mod.saveJson(target, { theme: 'light' });
  await ctx.sleep(100);
  watcher.close();
  t.equal(JSON.parse(readFileSync(target, 'utf8')), { theme: 'light' }, 'Saving again replaces the content');
  t.ok(names.some((n) => n !== 'app.json'), 'It writes to a temporary file first',
    'Only app.json itself was written. Write the new content to a temporary file next to it, then rename it.');
  t.ok(/\brename\s*\(/.test(ctx.code), 'The temporary file is renamed over the target', 'Use rename from fs/promises to swap the temporary file in.');
  const left = readdirSync(ctx.file('store/settings')).filter((n) => n !== 'app.json');
  t.equal(left, [], 'No temporary file is left behind');
  t.ok(existsSync(target), 'The target exists');
}
