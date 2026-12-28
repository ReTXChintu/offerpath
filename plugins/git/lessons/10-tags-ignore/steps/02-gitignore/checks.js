export default async function check(ctx, t) {
  const files = await ctx.files('HEAD');
  t.equal(await ctx.subject('HEAD'), 'Stop tracking .env', 'The last commit is "Stop tracking .env"');
  t.ok(!files.includes('.env'), '.env is no longer tracked', '.env is still in the last commit. Remove it from the index only, then commit.');
  t.ok(files.includes('.gitignore'), '.gitignore is committed', 'Stage .gitignore and include it in the commit.');
  t.ok(ctx.read('.env') !== null, '.env is still on disk', '.env was deleted from disk. Remove it from the index only (cached).');
  for (const f of ['.env', 'node_modules/express/index.js', 'app.log', 'logs/old.log']) {
    const r = await ctx.git('check-ignore', '-q', '--no-index', f);
    t.ok(r.code === 0, `${f} is ignored`, `${f} is not ignored. Check the line for it in .gitignore.`);
  }
  t.ok(!files.some((f) => f.startsWith('node_modules/') || f.endsWith('.log')), 'No node_modules or log file was committed');
  t.ok(await ctx.clean(), 'git status is clean', `git status shows: ${(await ctx.status()).join(', ')}`);
}
