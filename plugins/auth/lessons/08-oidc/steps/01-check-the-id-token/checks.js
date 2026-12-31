export default async function check(ctx, t) {
  const mod = await ctx.load(['createIdTokenCheck']);
  if (!mod) return;
  const redirectUri = 'https://app.test/callback';
  const idp = await ctx.provider({ clients: [{ id: 'web', redirectUris: [redirectUri] }] });
  const verifier = 'a-made-up-verifier-that-is-long-enough-for-pkce-1234';
  /** A whole sign-in at the provider, up to the ID token. */
  const idToken = async (nonce = 'nonce-1') => {
    const code = idp.codeFor({ clientId: 'web', redirectUri, verifier, nonce });
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: 'web', code_verifier: verifier });
    return (await (await fetch(idp.endpoints.token, { method: 'POST', body })).json()).id_token;
  };
  const checkIt = mod.createIdTokenCheck({ issuer: idp.issuer, clientId: 'web', jwksUrl: idp.endpoints.jwks });
  const run = async (token, ...kept) => {
    const r = await ctx.attempt(async () => checkIt(await token, kept.length ? kept[0] : 'nonce-1'));
    return r.error ? 'refused' : r.value;
  };
  const lie = async (faults, nonce) => {
    Object.assign(idp.faults, { idToken: null, key: null }, faults);
    const token = await idToken(nonce);
    Object.assign(idp.faults, { idToken: null, key: null });
    return token;
  };

  const good = await ctx.attempt(async () => checkIt(await idToken(), 'nonce-1'));
  t.equal(good.error ? ctx.describe(good.error) : good.value, { key: `${idp.issuer}|idp-user-1`, name: 'Asha', email: 'asha@example.test' }, 'A real ID token gives the user, known by issuer and subject');
  t.equal(await run(lie({ key: 'attacker' })), 'refused', 'Signed by a key the provider never published: refused', 'Anybody can write a token like this one.');
  t.equal(await run(lie({ key: 'none' })), 'refused', 'Not signed at all: refused');
  t.equal(await run(lie({ idToken: { aud: 'quiz-app' } })), 'refused', 'Made for another client: refused', 'The owner of the quiz app could use it to sign in here as this user.');
  t.equal(await run(lie({ idToken: { iss: 'https://id.evil.test' } })), 'refused', 'From another issuer: refused');
  t.equal(await run(lie({ idToken: { exp: ctx.clock.seconds() - 600 } })), 'refused', 'Expired ten minutes ago: refused');
  t.equal([await run(idToken('nonce-of-yesterday')), await run(lie({ idToken: { nonce: undefined } }))], ['refused', 'refused'], 'Another nonce, or none in the token: refused');
  t.equal(await run(lie({ idToken: { nonce: undefined } }), undefined), 'refused', 'No nonce on either side: refused', 'Two missing values are equal, but nobody started this sign-in.');
  const unverified = await run(lie({ idToken: { email: 'boss@example.test', email_verified: false } }));
  t.equal([unverified.key, unverified.email], [`${idp.issuer}|idp-user-1`, null], 'An unverified email is not passed on', 'Somebody typed the boss’s address at the provider, and your app would believe it.');
  t.equal((await run(lie({ idToken: { email_verified: undefined } }))).email, null, 'Also when the provider doesn’t say if it is verified');
  t.ok(idp.calls('/jwks').length <= 2, 'The keys are fetched once, not for each login', `They were fetched ${idp.calls('/jwks').length} times.`);
}
