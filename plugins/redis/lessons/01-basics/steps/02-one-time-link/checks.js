export default async function check(ctx, t) {
  const { createLoginLink, openLoginLink } = await ctx.load(['createLoginLink', 'openLoginLink']);
  const { redis, admin, wire } = ctx;

  await ctx.call('createLoginLink runs', () => createLoginLink(redis, 'abc', 'asha@example.com'));
  t.equal(await admin.get('login:abc'), 'asha@example.com', 'The email is stored under login:abc');
  const ttl = await admin.pttl('login:abc');
  t.ok(ttl > 895_000 && ttl <= 900_000, 'It expires in 15 minutes',
    ttl === -1 ? 'The key has no expiry: the link would work for ever.' : `It expires in ${Math.round(ttl / 1000)} seconds.`);

  t.equal(await ctx.call('openLoginLink runs', () => openLoginLink(redis, 'abc')), 'asha@example.com', 'The first click gets the email');
  t.equal(await openLoginLink(redis, 'abc'), null, 'The second click gets null');
  t.equal(await openLoginLink(redis, 'nope'), null, 'An unknown token gets null');

  let winners = 0;
  for (let i = 0; i < 20; i++) {
    await admin.set(`login:t${i}`, 'ben@example.com', 'EX', 60);
    const other = ctx.client();
    const both = await Promise.all([openLoginLink(redis, `t${i}`), openLoginLink(other, `t${i}`)]);
    winners += both.filter(Boolean).length;
    other.disconnect();
  }
  t.equal(winners, 20, 'Two clicks at the same moment: one gets in', `20 links let ${winners} people in: some worked twice.`);

  // The process dies right after the first command of createLoginLink reached the server.
  ctx.expectBreaks();
  const dead = wire.crashAfter((name) => !['get', 'exists', 'ttl', 'multi'].includes(name));
  void ctx.attempt(() => createLoginLink(ctx.client({ retryStrategy: null }), 'crash', 'chen@example.com'), 1000);
  await dead;
  const left = await admin.pttl('login:crash');
  t.ok(left !== -1, 'A crash in the middle leaves no key without an expiry',
    'The process died after its first command, and the key is there without an expiry. Give the value and the expiry in one command.');
}
