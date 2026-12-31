import { createTokens } from './tokens.mjs';

const APP = 'https://app.test';
const NAME = '__Host-refresh';
const MINUTE = 60_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const rows = [
    { id: 'n1', ownerId: 'u1', text: 'buy milk' },
    { id: 'n2', ownerId: 'u2', text: 'the surprise party' },
  ];
  const seen = [];
  const inner = mod.createApp({
    checkPassword: async (email, password) => {
      if (typeof email !== 'string' || typeof password !== 'string') throw new Error('scrypt got something that is no text');
      return password === 'mango-42' ? { id: email === 'asha@example.test' ? 'u1' : 'u2' } : null;
    },
    tokens: createTokens({ key: await ctx.key('login-1'), issuer: APP, audience: `${APP}/api`, store: ctx.refreshStore() }),
    notes: { findOne: async (filter) => rows.find((r) => Object.entries(filter).every(([k, v]) => r[k] === v)) ?? null },
  });
  const server = await ctx.serve((req, res) => {
    seen.push({ path: req.url, cookie: req.headers.cookie ?? '' });
    inner(req, res);
  });
  const open = () => {
    const browser = ctx.browser();
    browser.site(APP, server);
    const page = browser.page(APP);
    const post = (path, body) => page.fetch(APP + path, { method: 'POST', body });
    return {
      browser,
      page,
      post,
      login: (email = 'asha@example.test', password = 'mango-42') => post('/login', { email, password }),
      note: (id, access) => page.fetch(`${APP}/notes/${id}`, { headers: access ? { authorization: `Bearer ${access}` } : {} }),
      cookie: () => browser.cookie(APP, NAME),
    };
  };

  const asha = open();
  const login = await asha.login();
  const access = login.body?.access;
  if (!t.ok(login.status === 200 && typeof access === 'string', 'The login answers with an access token', `It answered ${login.status} ${ctx.show(login.body)}.`)) return;
  const cookie = asha.cookie();
  if (!t.ok(cookie, `The refresh token arrives in the cookie ${NAME}`, `The browser has no such cookie. ${asha.browser.refused().join('; ')}`.trim())) return;
  t.ok(cookie.httpOnly && cookie.secure && cookie.sameSite === 'strict' && !JSON.stringify(login.body).includes(cookie.value), 'No script and no other site can use it', 'It needs HttpOnly, Secure and SameSite=Strict, and must not be in the body as well.');
  t.ok(Math.abs(cookie.expires - ctx.clock.now() - 30 * 24 * 60 * MINUTE) < MINUTE, 'It lives for 30 days', cookie.expires === Infinity ? 'It is gone when the browser closes.' : `It lives for ${Math.round((cookie.expires - ctx.clock.now()) / 86_400_000)} days.`);
  t.ok(/no-store/.test(login.headers['cache-control'] ?? ''), 'The answer with a token is not cached');
  const failed = open();
  const wrong = [await failed.login('asha@example.test', 'papaya'), await failed.post('/login', { email: { $ne: '' }, password: ['x'] }), await failed.post('/login')];
  t.equal([wrong.map((r) => r.status), failed.cookie()], [[401, 401, 401], undefined], 'A wrong password, values that aren’t texts, or no body: 401 and no cookie');

  t.equal([(await asha.note('n1', access)).body?.text, (await asha.note('n1')).status, (await asha.note('n1', 'made-up')).status], ['buy milk', 401, 401], 'The access token opens the user’s note; without a good one it is 401');
  t.status(await asha.note('n2', access), 404, 'Somebody else’s note: 404');

  ctx.clock.advance(6 * MINUTE);
  t.status(await asha.note('n1', access), 401, 'After six minutes the access token is over');
  const refreshed = await asha.post('/refresh');
  t.equal([refreshed.status, (await asha.note('n1', refreshed.body?.access)).status], [200, 200], 'A refresh gives a new one that works');
  t.ok(asha.cookie() && asha.cookie().value !== cookie.value, 'And a new cookie');

  // The theft: malware copied the cookie, and is faster.
  const stolen = asha.cookie().value;
  const thief = open();
  thief.browser.plant(APP, `${NAME}=${stolen}; Path=/; Secure; HttpOnly`);
  await thief.post('/refresh');
  const late = await asha.post('/refresh');
  t.equal([late.status, asha.cookie()], [401, undefined], 'The user comes second: 401, and the dead cookie is cleared');
  t.status(await thief.post('/refresh'), 401, 'And the thief is out as well');

  const ravi = open();
  await ravi.login('ravi@example.test');
  const copy = ravi.cookie().value;
  t.equal([(await ravi.post('/logout')).status, ravi.cookie()], [204, undefined], 'Logout: 204, and the cookie is gone');
  thief.browser.plant(APP, `${NAME}=${copy}; Path=/; Secure; HttpOnly`);
  t.status(await thief.post('/refresh'), 401, 'After the logout, a copy of the cookie is worth nothing', 'The browser forgot the token, and the server didn’t.');
  t.equal([(await open().post('/logout')).status, (await open().post('/refresh')).status], [204, 401], 'Without a cookie: logout 204, refresh 401');
  seen.length = 0;
  await asha.login();
  await asha.browser.page('https://evil.test').submit(`${APP}/refresh`, {});
  await asha.browser.page('https://evil.test').click(`${APP}/notes/n1`);
  t.ok(seen.slice(1).every((r) => !r.cookie.includes(NAME)), 'Another site never makes the browser send it');
}
