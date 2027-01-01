const DAY = 24 * 60 * 60 * 1000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createRefreshTokens']);
  if (!mod) return;
  Math.random = () => 0.123456789;
  const store = ctx.refreshStore();
  const tokens = mod.createRefreshTokens({ store });
  const use = async (token) => {
    const r = await ctx.attempt(() => tokens.refresh(token));
    return r.error ? 'refused' : r.value;
  };

  const first = await tokens.issue('u1');
  const next = await use(first);
  if (!t.ok(next?.userId === 'u1' && typeof next.token === 'string' && next.token !== first, 'A refresh gives the user and a new token', `It gave ${ctx.show(next)}.`)) return;
  t.ok(first.length >= 22 && !JSON.stringify(store.rows).includes(first) && !JSON.stringify(store.rows).includes(next.token), 'The table can’t be used to refresh', 'It holds the token itself, or the token is too short.');
  t.equal(await use(first), 'refused', 'The old token is dead after its use');
  t.equal((await use(next.token)).userId, 'u1', 'The new one works');
  t.equal([await use('made-up'), await use(undefined), await use(store.rows[0].hash)], ['refused', 'refused', 'refused'], 'A made-up token is refused, and so is a hash from the table');

  const shared = await tokens.issue('u2');
  const race = await Promise.all([use(shared), use(shared), use(shared)]);
  t.equal(race.filter((r) => r !== 'refused').length, 1, 'Three uses at the same moment: one wins', 'More than one request got a new token, so the family of tokens now has two living members.');

  const [a, b] = [await tokens.issue('u3'), await tokens.issue('u4')];
  ctx.clock.advance(29 * DAY);
  t.equal((await use(a)).userId, 'u3', 'It still works after 29 days');
  ctx.clock.advance(2 * DAY);
  t.equal(await use(b), 'refused', 'It is dead after 30 days');
}
