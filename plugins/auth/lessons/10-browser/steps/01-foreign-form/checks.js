const BANK = 'https://shop.test';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const run = async (sameSite) => {
    const done = [];
    const app = mod.createApp({
      origin: BANK,
      sessions: new Map([['s1', { userId: 'asha', balance: 500 }]]),
      transfer: (from, to, amount) => done.push({ from, to, amount }),
    });
    const server = await ctx.serve(app);
    const browser = ctx.browser();
    browser.site(BANK, server);
    browser.plant(BANK, `sid=s1; Path=/; Secure; HttpOnly; SameSite=${sameSite}`);
    return { done, browser, server };
  };
  const evil = { to: 'mallory', amount: '500' };

  const lax = await run('Lax');
  const own = await lax.browser.page(BANK).submit(`${BANK}/transfer`, { to: 'ravi', amount: '20' });
  t.equal([own.status, lax.done], [200, [{ from: 'asha', to: 'ravi', amount: 20 }]], 'The bank’s own form works');
  const json = await lax.browser.page(BANK).fetch(`${BANK}/transfer`, { method: 'POST', body: { to: 'ravi', amount: 5 } });
  t.equal([json.status, lax.done.length], [200, 2], 'And so does fetch from its own page');
  lax.done.length = 0;

  await lax.browser.page('https://evil.test').click(`${BANK}/transfer?to=mallory&amount=500`);
  t.equal(lax.done, [], 'A link to /transfer?to=mallory moves no money', 'SameSite=Lax sends the cookie with a link, and the route listens to GET.');
  const sibling = await lax.browser.page('https://blog.shop.test').submit(`${BANK}/transfer`, evil);
  t.equal([sibling.status, lax.done], [403, []], 'A form on blog.shop.test is refused with 403', 'It is the same site, so SameSite=Lax doesn’t stop it.');

  const none = await run('None');
  const foreign = await none.browser.page('https://evil.test').submit(`${BANK}/transfer`, evil);
  t.equal([foreign.status, none.done], [403, []], 'A form on evil.test is refused, also when the cookie comes along');
  for (const origin of ['https://shop.test.evil.test', 'https://evilshop.test', 'http://shop.test'])
    await none.browser.page(origin).submit(`${BANK}/transfer`, evil).catch(() => {});
  t.equal(none.done, [], 'Look-alikes such as shop.test.evil.test are refused');
  const asText = await none.browser.page('https://evil.test').fetch(`${BANK}/transfer`, { method: 'POST', body: '{"to":"mallory","amount":500}', credentials: 'include' });
  t.equal([asText.sent, none.done], [true, []], 'So is a fetch that needs no preflight');
  const raw = await none.server.http.post('/transfer').set('Cookie', 'sid=s1').type('form').send(evil);
  const nul = await none.server.http.post('/transfer').set('Cookie', 'sid=s1').set('Origin', 'null').type('form').send(evil);
  t.equal([raw.status, nul.status, none.done], [403, 403, []], 'No Origin, or the origin "null": 403');
  const later = await none.server.http.delete('/a-route-of-next-year').set('Cookie', 'sid=s1').set('Origin', 'https://evil.test');
  t.status(later, 403, 'A route that is added later is protected too', 'Only the transfer route has the check.');
  const read = await none.browser.page('https://mail.test').click(`${BANK}/balance`);
  t.equal([read.status, JSON.parse(read.text).balance], [200, 500], 'Reading still works after a link from another site');
}
