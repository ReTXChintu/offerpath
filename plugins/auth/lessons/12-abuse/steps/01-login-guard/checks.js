const MINUTE = 60_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createLoginGuard']);
  if (!mod) return;
  const make = () => {
    const w = { verified: 0 };
    const login = mod.createLoginGuard({
      pairLimit: 5,
      addressLimit: 20,
      windowMs: 15 * MINUTE,
      verify: async (email, password) => {
        w.verified += 1;
        await new Promise((resolve) => setImmediate(resolve));
        return String(email).toLowerCase() === 'asha@example.test' && password === 'mango-42';
      },
    });
    w.try = (password, ip = '198.51.100.7', email = 'asha@example.test') => login({ email, password, ip });
    w.fail = async (n, ...rest) => {
      const out = [];
      for (let i = 0; i < n; i++) out.push((await w.try(`guess-${i}`, ...rest)).status);
      return out;
    };
    return w;
  };

  const w = make();
  t.equal(await w.try('mango-42'), { ok: true }, 'The right password signs in');
  t.equal(await w.fail(5), [401, 401, 401, 401, 401], 'Five wrong ones get 401');
  const before = w.verified;
  const sixth = await w.try('guess-6');
  t.equal(sixth, { ok: false, status: 429, retryAfter: 900 }, 'The sixth gets 429, and the seconds to wait');
  t.equal([(await w.try('mango-42')).status, w.verified], [429, before], 'Then even the right password is refused, and nothing is hashed', 'A guesser could go on and see which password is the right one.');
  t.equal((await w.try('guess', undefined, ' ASHA@example.test')).status, 429, 'Writing the address in capitals doesn’t help');
  t.equal(await w.try('mango-42', '203.0.113.50'), { ok: true }, 'The owner, on another address, still gets in', 'Anybody could lock her out with five wrong guesses.');
  ctx.clock.advance(5 * MINUTE);
  t.equal((await w.try('x')).retryAfter, 600, 'After 5 minutes there are 600 seconds left', 'Refused tries must not start the time again.');
  ctx.clock.advance(10 * MINUTE + 1000);
  t.equal(await w.try('mango-42'), { ok: true }, 'After the window the user can try again');

  const spray = make();
  const answers = [];
  for (let i = 0; i < 25; i++) answers.push((await spray.try('Summer2026!', '198.51.100.9', `user${i}@example.test`)).status);
  t.equal([answers.filter((s) => s === 401).length, answers.at(-1)], [20, 429], 'One password for 25 accounts: the address is stopped after 20', 'Each account has only one failure, so a counter per account never sees it.');

  const parallel = make();
  const burst = await Promise.all(Array.from({ length: 50 }, (_, i) => parallel.try(`p${i}`)));
  t.ok(parallel.verified <= 5 && burst.filter((r) => r.status === 429).length === 45, 'Fifty parallel guesses: only five are checked', `${parallel.verified} passwords were checked. All of them read the counter before anybody had raised it.`);

  const typo = make();
  await typo.fail(4);
  await typo.try('mango-42');
  t.equal((await typo.fail(4)).concat((await typo.try('mango-42')).ok), [401, 401, 401, 401, true], 'A success clears the user’s earlier typos');
  const office = make();
  const good = [];
  for (let i = 0; i < 30; i++) good.push((await office.try('mango-42')).ok);
  t.ok(good.every(Boolean), 'Thirty good logins from one office address are fine', 'A success must not count as a failure of the address.');
}
