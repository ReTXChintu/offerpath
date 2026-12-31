import { createTokens } from './tokens.mjs';

const APP = 'https://app.test';
const NAME = '__Host-refresh';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const redirectUri = `${APP}/callback`;
  const idp = await ctx.provider({ clients: [{ id: 'login-service', redirectUris: [redirectUri] }] });
  const people = [];
  const pending = new Map();
  const service = createTokens({ key: await ctx.key('login-1'), issuer: APP, audience: `${APP}/api`, store: ctx.refreshStore() });
  const server = await ctx.serve(
    mod.createApp({
      redirectUri,
      pending,
      tokens: service,
      provider: { issuer: idp.issuer, clientId: 'login-service', authorizeUrl: idp.endpoints.authorize, tokenUrl: idp.endpoints.token, jwksUrl: idp.endpoints.jwks },
      users: {
        findOrCreate: async (who) => {
          let user = people.find((p) => p.key === who?.key);
          if (!user) people.push((user = { id: `u${people.length + 1}`, ...who }));
          return user;
        },
      },
    }),
  );
  const open = () => {
    const browser = ctx.browser();
    browser.site(APP, server);
    return browser;
  };
  /** Sign in; `stop` ends before the callback and gives its address. */
  const start = async (browser, { returnTo, stop = false } = {}) => {
    const url = `${APP}/signin${returnTo === undefined ? '' : `?returnTo=${encodeURIComponent(returnTo)}`}`;
    if (!stop) return browser.visit(url);
    const first = await browser.visit(url, { follow: false });
    return (await browser.page(APP).click(first.next, { follow: false })).next;
  };
  /** The page the browser came to after the callback, if the callback sent it on. */
  const after = (res) => {
    const at = res.hops.findIndex((h) => h.url.startsWith(redirectUri));
    const hop = res.hops[at];
    return hop?.location ? new URL(hop.location, APP).href : `status ${hop?.status ?? res.status}`;
  };

  const browser = open();
  const first = await browser.visit(`${APP}/signin?returnTo=/orders`, { follow: false });
  const q = Object.fromEntries(new URL(first.next ?? APP).searchParams);
  const tx = browser.cookie(APP, '__Host-tx');
  t.ok(first.next?.startsWith(idp.endpoints.authorize) && q.state && q.nonce && q.code_challenge && q.code_challenge_method === 'S256' && /\bopenid\b/.test(q.scope ?? ''), 'The start goes to the provider, with state, nonce and PKCE', `The address has ${ctx.show(q)}.`);
  t.ok(tx && tx.httpOnly && tx.secure && pending.size === 1 && !Object.values(q).includes(tx.value), 'The transaction stays on the server, and the cookie __Host-tx holds only its id', tx ? 'Is the transaction in the pending Map, and the cookie HttpOnly?' : `The browser has no such cookie. ${browser.refused().join('; ')}`.trim());

  const done = await start(browser, { returnTo: '/orders?page=2' });
  t.equal(after(done), `${APP}/orders?page=2`, 'Through the provider and back: the user lands where they wanted to go', `The way was: ${done.hops.map((h) => `${h.status} ${new URL(h.url).pathname}`).join(' → ')}. If the transaction was missing, look at the SameSite of its cookie.`);
  const refresh = browser.cookie(APP, NAME);
  t.equal(people, [{ id: 'u1', key: `${idp.issuer}|idp-user-1`, name: 'Asha', email: 'asha@example.test' }], 'There is one user, known by issuer and subject');
  const used = refresh && (await ctx.attempt(() => service.refresh(refresh.value)));
  t.ok(used?.value?.userId === 'u1' && refresh.httpOnly && refresh.secure && refresh.sameSite === 'strict', 'They have the refresh cookie of part 2, and it works', refresh ? 'The cookie has other flags, or its token is unknown.' : 'There is no refresh cookie.');
  await start(open());
  t.equal(people.length, 1, 'A second sign-in finds the same user');

  const refused = async (label, act, why) => {
    const b = open();
    const before = people.length;
    const res = await act(b);
    Object.assign(idp.faults, { idToken: null, key: null, authorize: null, token: null });
    const bad = b.cookie(APP, NAME) ? 'They are signed in.' : people.length !== before ? 'A user was made.' : res.status !== 400 ? `The answer was ${res.status}.` : null;
    t.ok(!bad, label, `${bad} ${why ?? ''}`.trim());
  };
  await refused('Attack: the victim opens the attacker’s callback address', async (b) => b.page('https://evil.test').click(await start(open(), { stop: true })), 'The victim would work in the attacker’s account without noticing.');
  let exchanges = idp.calls('/token').length;
  await refused('Attack: the same, while the victim’s own sign-in is waiting', async (b) => {
    await start(b, { stop: true });
    return b.page('https://evil.test').click(await start(open(), { stop: true }));
  });
  t.equal(idp.calls('/token').length, exchanges, 'The wrong state stops it before the token request', 'Your service sent the attacker’s code to the provider. Compare the state first.');
  await refused('The user says no at the provider', async (b) => ((idp.faults.authorize = 'access_denied'), start(b)));
  await refused('An ID token signed by somebody else', async (b) => ((idp.faults.key = 'attacker'), start(b)));
  await refused('An ID token for another app', async (b) => ((idp.faults.idToken = { aud: 'quiz' }), start(b)));
  await refused('An ID token with an old nonce', async (b) => ((idp.faults.idToken = { nonce: 'recorded-yesterday' }), start(b)));
  await refused('A token endpoint in trouble', async (b) => ((idp.faults.token = { status: 503, body: {} }), start(b)));
  /** The user thinks for a while on the provider's page, in a browser that never forgets a cookie. */
  const slowly = async (b, minutes) => {
    const { next } = await b.visit(`${APP}/signin`, { follow: false });
    const { value } = b.cookie(APP, '__Host-tx') ?? {};
    ctx.clock.advance(minutes * 60_000);
    b.plant(APP, `__Host-tx=${value}; Path=/; Secure; HttpOnly; SameSite=Lax`);
    return b.page(APP).click(next);
  };
  await refused('Somebody who comes back after 11 minutes', (b) => slowly(b, 11), 'The server must look at the age itself.');
  t.equal(after(await slowly(open(), 9)), `${APP}/`, 'After 9 minutes it still works');

  const again = open();
  const url = await start(again, { stop: true });
  const txCookie = again.cookie(APP, '__Host-tx').value;
  await again.page(idp.issuer).click(url, { follow: false });
  exchanges = idp.calls('/token').length;
  again.plant(APP, `__Host-tx=${txCookie}; Path=/; Secure; HttpOnly; SameSite=Lax`);
  const second = await again.page(idp.issuer).click(url, { follow: false });
  t.equal([second.status, idp.calls('/token').length], [400, exchanges], 'The same callback address works once', 'The transaction was still on the server at the second visit.');

  const away = [];
  for (const returnTo of ['https://evil.test/', '//evil.test', '/\\evil.test']) {
    const to = after(await start(open(), { returnTo }).catch((e) => ({ hops: [{ url: redirectUri, status: 302, location: /open (\S+):/.exec(e.message)?.[1] }] })));
    if (to !== `${APP}/`) away.push(`${returnTo} led to ${to}`);
  }
  t.equal(away, [], 'returnTo never leads to another site');
  idp.user = { sub: 'idp-user-9', email: 'boss@example.test', email_verified: false, name: 'Mallory' };
  await start(open());
  t.equal(people.at(-1), { id: 'u2', key: `${idp.issuer}|idp-user-9`, name: 'Mallory', email: null }, 'An unverified address is not taken over');
}
