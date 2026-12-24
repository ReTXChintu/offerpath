import { mkdirSync } from 'node:fs';

export default async function check(ctx, t) {
  const mod = await ctx.load(['loadSettings']);
  if (!mod) return;
  const elsewhere = ctx.file('somewhere-else');
  mkdirSync(elsewhere, { recursive: true });
  const before = process.cwd();
  process.chdir(elsewhere);
  let r;
  try {
    r = await ctx.timeout(Promise.resolve().then(() => mod.loadSettings()).then((value) => ({ value }), (error) => ({ error })), 3000, 'loadSettings never resolved.');
  } finally {
    process.chdir(before);
  }
  if (r.error) {
    const e = r.error;
    const why = e.code === 'ENOENT'
      ? 'settings.json was looked for in the working directory, not next to your module. Build the path from import.meta.dirname.'
      : /require is not defined/.test(e.message)
        ? 'There is no require in an ES module. Import the .cjs file, or make a require with createRequire.'
        : ctx.describe(e);
    return t.fail('loadSettings works from another folder', why);
  }
  t.pass('loadSettings works from another folder');
  t.equal(r.value, { appName: 'Offerpath', pageSize: 20, legacyVersion: '2.4.1', slug: 'offerpath' }, 'It returns the settings, legacyVersion and slug');
}
