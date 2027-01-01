const MINUTE = 60_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createVerifier']);
  if (!mod) return;
  const idp = await ctx.provider();
  const evil = await ctx.provider();
  const audience = 'https://api.test';
  const verify = mod.createVerifier({ jwksUrl: idp.endpoints.jwks, issuer: idp.issuer, audience });
  const make = (sub, options = {}, over = {}) => {
    const now = ctx.clock.seconds();
    return idp.sign({ iss: idp.issuer, aud: audience, sub, iat: now, exp: now + 3600, ...over }, options);
  };
  const run = async (token) => {
    const r = await ctx.attempt(async () => verify(await token));
    return r.error ? 'refused' : r.value?.sub;
  };
  const fetches = () => idp.calls('/jwks').length;

  const subs = [];
  for (let i = 0; i < 5; i++) subs.push(await run(make(`u${i}`)));
  t.equal(subs, ['u0', 'u1', 'u2', 'u3', 'u4'], 'Tokens of the provider are accepted');
  t.equal(fetches(), 1, 'Five tokens cost one fetch of the keys', `There were ${fetches()} requests to the JWKS.`);

  const old = await make('old');
  ctx.clock.advance(MINUTE);
  await idp.rotate();
  t.equal(await run(make('new')), 'new', 'After a rotation the new key works without a restart', 'The verifier refuses a kid it hasn’t seen. When does it look at the JWKS again?');
  t.equal(await run(old), 'old', 'Tokens signed with the old key still work', 'Which of the keys in the set did you use?');

  ctx.clock.advance(MINUTE);
  const before = fetches();
  const junk = [];
  for (let i = 0; i < 20; i++) {
    const key = await ctx.key(`junk-${i}`);
    junk.push(await run(make('mallory', { key })));
  }
  t.ok(junk.every((r) => r === 'refused'), 'Tokens with a made-up kid are refused');
  t.ok(fetches() - before <= 2, 'And 20 of them don’t cause 20 fetches', `They caused ${fetches() - before}. Anybody could use you to flood the provider.`);

  ctx.clock.advance(MINUTE);
  const forged = [
    await run(make('mallory', { key: evil.attacker, header: { jku: evil.endpoints.jwks, kid: evil.attacker.kid } })),
    await run(make('mallory', { key: evil.attacker, header: { jwk: evil.attacker.jwk } })),
    await run(make('mallory', { key: idp.attacker })),
  ];
  t.equal([forged, evil.calls('/jwks').length], [['refused', 'refused', 'refused'], 0], 'A token can’t bring its own key (jku, jwk) or borrow a real kid');
  t.equal([await run(make('x', {}, { aud: 'https://quiz.test' })), await run(make('x', {}, { iss: evil.issuer }))], ['refused', 'refused'], 'Another audience or issuer is still refused');

  await idp.rotate({ drop: true });
  ctx.clock.advance(15 * MINUTE);
  t.equal(await run(old), 'refused', 'A key the provider withdrew stops working after a while', 'It was accepted 15 minutes after it left the JWKS.');
}
