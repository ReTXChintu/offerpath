export default async function check(ctx, t) {
  const mod = await ctx.load(['checkAndUpgrade']);
  if (!mod) return;
  const run = async (passwordHash, password, broken = false) => {
    const saved = [];
    const tools = {
      current: { hash: async (p) => `scrypt$new$${p}`, verify: async (p, h) => h === `scrypt$new$${p}` },
      legacy: { verify: async (p, h) => h === `sha:${p}` },
      save: async (id, hash) => {
        if (broken) throw new Error('database is read-only');
        saved.push([id, hash]);
      },
    };
    const r = await ctx.attempt(() => mod.checkAndUpgrade({ id: 'u1', passwordHash }, password, tools));
    return { result: r.error ? ctx.describe(r.error) : r.value, saved };
  };
  t.equal(await run('sha:mango', 'mango'), { result: true, saved: [['u1', 'scrypt$new$mango']] }, 'A right password with an old hash signs in and stores a new hash');
  t.equal(await run('sha:mango', 'papaya'), { result: false, saved: [] }, 'A wrong password changes nothing', 'Storing the hash of a wrong password would hand the account to whoever typed it.');
  t.equal(await run('scrypt$new$mango', 'mango'), { result: true, saved: [] }, 'A new hash is checked and left alone');
  t.equal(await run('scrypt$new$mango', 'papaya'), { result: false, saved: [] }, 'A wrong password on a new hash is refused');
  t.equal(await run('sha:mango', 'mango', true), { result: true, saved: [] }, 'If saving fails, the person is still signed in');
}
