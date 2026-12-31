export default async function check(ctx, t) {
  const mod = await ctx.load(['createRefreshTokens']);
  if (!mod) return;
  const store = ctx.refreshStore();
  const tokens = mod.createRefreshTokens({ store });
  const use = async (token) => {
    const r = await ctx.attempt(() => tokens.refresh(token));
    return r.error ? 'refused' : r.value;
  };

  const laptop = await tokens.issue('u1');
  const phone = await tokens.issue('u1');
  const one = await use(laptop);
  const two = await use(one.token);
  t.ok(two?.userId === 'u1' && two.token && two.token !== one.token, 'Refreshing in a row works', `The second refresh gave ${ctx.show(two)}.`);
  t.ok(!JSON.stringify(store.rows).includes(two.token), 'The table still holds no token');

  // A thief copied `two`, and is faster than the user.
  const stolen = two.token;
  const thief = await use(stolen);
  t.equal(thief.userId, 'u1', 'The thief refreshes first, and nobody can know');
  t.equal(await use(stolen), 'refused', 'The user refreshes with the same token: refused');
  t.equal(await use(thief.token), 'refused', 'And now the thief’s new token is dead too', 'The used token came back, which is the sign of a theft, and the thief is still inside.');
  t.equal((await use(phone)).userId, 'u1', 'The same user’s phone stays signed in', 'Another login is another family.');
  t.equal((await use(await tokens.issue('u1'))).userId, 'u1', 'A new login works');

  const victim = await tokens.issue('u2');
  let last = await use(victim);
  for (let i = 0; i < 3; i++) last = await use(last.token);
  await use(victim);
  t.equal(await use(last.token), 'refused', 'Also a very old token of the family gives the theft away', 'The first token came back after four refreshes, and the newest one still works.');

  const raced = await tokens.issue('u3');
  const both = await Promise.all([use(raced), use(raced)]);
  const alive = [];
  for (const r of both) if (r !== 'refused') alive.push(await use(r.token));
  t.ok(both.filter((r) => r !== 'refused').length <= 1 && alive.every((r) => r === 'refused'), 'Two uses at the same moment end the family as well', 'After the race, a token of the revoked family still works. Was it inserted after the revocation?');
  t.equal([await use('made-up'), await use(undefined)], ['refused', 'refused'], 'A made-up token is only refused');
}
