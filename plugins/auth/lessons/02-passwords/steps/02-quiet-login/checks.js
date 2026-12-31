export default async function check(ctx, t) {
  const mod = await ctx.load(['createLogin']);
  if (!mod) return;
  let work = 0;
  const made = [];
  const passwords = {
    hash: async (p) => {
      work += 1;
      made.push(p);
      return `slow$${p}`;
    },
    verify: async (p, h) => {
      if (typeof h !== 'string' || !h.startsWith('slow$')) return false;
      work += 1;
      return h === `slow$${p}`;
    },
  };
  const table = [{ id: 'u1', email: 'asha@example.test', passwordHash: 'slow$mango-42', phone: '555-0100' }];
  const users = { findByEmail: async (email) => table.find((u) => u.email === email) ?? null };
  const login = mod.createLogin({ users, passwords });
  const run = async (email, password) => {
    const before = work;
    const result = await login(email, password);
    return { result, work: work - before };
  };
  const failed = { ok: false, error: 'Wrong email or password.' };

  await run('warm-up@example.test', 'x');
  const good = await run('asha@example.test', 'mango-42');
  t.equal(good.result, { ok: true, user: { id: 'u1', email: 'asha@example.test' } }, 'The right password signs in, and only id and email come back');
  const wrong = await run('asha@example.test', 'papaya');
  const unknown = await run('nobody@example.test', 'papaya');
  t.equal(wrong.result, failed, 'A wrong password: the general message');
  t.equal(unknown.result, failed, 'An unknown address: exactly the same answer');
  t.ok(wrong.work > 0 && unknown.work === wrong.work, 'An unknown address takes the same slow work as a wrong password', `A wrong password took ${wrong.work} slow hash(es), an unknown address ${unknown.work}. With a stopwatch, anybody can tell them apart.`);
  t.equal((await run(' Asha@Example.test ', 'mango-42')).result.ok, true, 'Capitals and spaces around the address don’t matter');
  const tries = [];
  for (const p of [...made, '', undefined]) tries.push((await run('nobody@example.test', p)).result.ok);
  t.ok(tries.every((ok) => ok === false), 'Nobody can sign in to an account that doesn’t exist', 'An unknown address with the password of the dummy hash was let in.');
}
