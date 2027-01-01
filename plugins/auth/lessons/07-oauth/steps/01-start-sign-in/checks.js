export default async function check(ctx, t) {
  const mod = await ctx.load(['startSignIn']);
  if (!mod) return;
  Math.random = () => 0.123456789;
  const redirectUri = 'https://app.test/callback?from=idp&x=1';
  const idp = await ctx.provider({ clients: [{ id: 'photo app', redirectUris: [redirectUri] }] });
  const start = () => mod.startSignIn({ authorizeUrl: idp.endpoints.authorize, clientId: 'photo app', redirectUri, scope: 'openid photos:read' });
  const { url: made, transaction } = start();
  const url = new URL(String(made));
  const q = Object.fromEntries(url.searchParams);

  t.equal([url.origin + url.pathname, q.response_type, q.client_id, q.redirect_uri, q.scope], [idp.endpoints.authorize, 'code', 'photo app', redirectUri, 'openid photos:read'], 'The address asks for a code, for this client, address and scope', 'Something in the address is missing or not encoded. It has: ' + ctx.show(q));
  t.equal(q.state, transaction?.state, 'The state in the address is the one you keep');
  const { verifier } = transaction;
  t.ok(/^[\w.~-]{43,128}$/.test(verifier ?? ''), 'The verifier has 43 to 128 allowed characters', `It is ${ctx.show(verifier)}.`);
  t.ok(!url.href.includes(verifier), 'The verifier doesn’t leave the server yet', 'It is in the address, so whoever sees the address can use the code.');
  t.equal(q.code_challenge_method, 'S256', 'The method is S256');
  const again = start();
  t.ok(again.transaction.state !== transaction.state && again.transaction.verifier !== verifier && String(transaction.state).length >= 16, 'State and verifier are random and new each time');

  const res = await fetch(url, { redirect: 'manual' });
  const back = res.headers.get('location') ? new URL(res.headers.get('location')) : null;
  const code = back?.searchParams.get('code');
  if (!t.ok(code, 'The provider accepts the request and sends a code back', back ? `It answered ${back.searchParams.get('error')}: ${back.searchParams.get('error_description')}` : `It showed an error: ${ctx.show(await res.text())}`)) return;
  const redeem = async (v, c = code) =>
    (await fetch(idp.endpoints.token, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: c, redirect_uri: redirectUri, client_id: 'photo app', code_verifier: v }) })).status;
  t.equal(await redeem(verifier), 200, 'Your verifier redeems the code', 'The provider hashed your verifier and got another challenge. Is it base64url of the SHA-256 of the text?');
  const second = new URL((await fetch(start().url, { redirect: 'manual' })).headers.get('location')).searchParams.get('code');
  t.equal(await redeem(q.code_challenge, second), 400, 'A thief with the code and the challenge gets nothing');
}
