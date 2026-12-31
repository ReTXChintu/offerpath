export default async function check(ctx, t) {
  const mod = await ctx.load(['finishSignIn']);
  if (!mod) return;
  const redirectUri = 'https://app.test/callback';
  const idp = await ctx.provider({ clients: [{ id: 'photo-app', redirectUris: [redirectUri] }] });
  const config = { issuer: idp.issuer, tokenUrl: idp.endpoints.token, clientId: 'photo-app', redirectUri };
  const verifier = 'a-made-up-verifier-that-is-long-enough-for-pkce-1234';
  const transaction = { state: 'state-of-this-browser', verifier };
  const code = (v = verifier) => idp.codeFor({ clientId: 'photo-app', redirectUri, verifier: v });
  const address = (params) => {
    const url = new URL(redirectUri);
    for (const [k, v] of Object.entries({ state: transaction.state, iss: idp.issuer, ...params })) if (v !== undefined) url.searchParams.set(k, v);
    return url.href;
  };
  const run = (url, tx = transaction) => ctx.attempt(() => mod.finishSignIn(url, tx, config));

  const good = await run(address({ code: code() }));
  t.ok(good.value?.access_token && good.value?.token_type === 'Bearer', 'A right callback ends with the token response', good.error ? `It rejected: ${ctx.describe(good.error)}` : `It gave ${ctx.show(good.value)}. Which content type does a token endpoint read?`);

  const calls = () => idp.calls('/token').length;
  const refusedEarly = async (label, url, tx, why) => {
    const before = calls();
    const r = await run(url, tx);
    t.ok(r.error instanceof Error && calls() === before, label, r.error ? `It threw, but only after it had called the token endpoint. ${why ?? ''}`.trim() : `It was accepted. ${why ?? ''}`.trim());
    return r;
  };
  await refusedEarly('Another state is refused before the token request', address({ code: code(), state: 'state-of-the-attacker' }), transaction, 'The attacker’s code would sign this user in to the attacker’s account.');
  await refusedEarly('A missing state is refused', address({ code: code(), state: undefined }), transaction);
  await refusedEarly('A browser that never started a sign-in is refused', address({ code: code() }), null);
  await refusedEarly('Also when neither side has a state', address({ code: code(), state: undefined }), null, 'Two missing values are equal.');
  await refusedEarly('Also when the kept state is empty', address({ code: code(), state: undefined }), { verifier });
  await refusedEarly('An answer from another issuer is refused', address({ code: code(), iss: 'https://id.evil.test' }));
  const denied = await refusedEarly('When the user says no, there is no token request', address({ error: 'access_denied' }));
  t.ok(/access_denied/.test(denied.error?.message ?? ''), 'And the error says access_denied', `The message is ${ctx.show(denied.error?.message)}.`);

  const wrong = await run(address({ code: code('the-verifier-of-somebody-else-entirely-000000000') }));
  t.ok(wrong.error instanceof Error, 'A code of another sign-in is an error', `The provider refused it, and the function gave ${ctx.show(wrong.value)}.`);
  idp.faults.token = { status: 503, body: { error: 'temporarily_unavailable' } };
  t.ok((await run(address({ code: code() }))).error instanceof Error, 'A token endpoint in trouble is an error');
}
