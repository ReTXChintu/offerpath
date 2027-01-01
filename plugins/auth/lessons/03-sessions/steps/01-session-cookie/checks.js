const SHOP = 'https://shop.test';
const NAME = '__Host-sid';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  Math.random = () => 0.123456789;
  const sessions = new Map();
  const seen = [];
  const inner = mod.createApp({
    sessions,
    checkPassword: async (email, password) => (password === 'mango-42' ? { id: email === 'asha@example.test' ? 'u1' : 'u2' } : null),
  });
  const server = await ctx.serve((req, res) => {
    seen.push({ method: req.method, path: req.url, cookie: req.headers.cookie ?? '' });
    inner(req, res);
  });
  const signIn = async (email = 'asha@example.test', password = 'mango-42') => {
    const browser = ctx.browser();
    browser.site(SHOP, server);
    const res = await browser.page(SHOP).fetch(`${SHOP}/login`, { method: 'POST', body: { email, password } });
    return { browser, res, cookie: browser.cookie(SHOP, NAME) };
  };

  const { browser, res, cookie } = await signIn();
  t.equal([res.status, res.body], [200, { userId: 'u1' }], 'The right password signs in');
  if (!t.ok(cookie, `The browser keeps a cookie named ${NAME}`, browser.refused().length ? `The browser refused it: ${browser.refused().join('; ')}.` : 'No such cookie was set.')) return;
  t.equal((await browser.page(SHOP).fetch(`${SHOP}/me`)).body, { userId: 'u1' }, 'The next request is signed in');
  const value = decodeURIComponent(cookie.value);
  const second = (await signIn()).cookie;
  t.ok(value.length >= 22 && !value.includes('u1') && second?.value !== cookie.value, 'Its value is a long random id, new for each login', second?.value === cookie.value ? 'Two logins got the same value.' : `The value ${ctx.show(value)} can be guessed.`);
  t.equal(sessions.get(value)?.userId, 'u1', 'The server keeps who the id belongs to');
  t.ok(!browser.page(SHOP).documentCookie().includes(NAME), 'A script in the page can’t read it', 'document.cookie shows it, so one injected script can carry the session away.');
  t.ok(cookie.secure, 'It never travels over plain HTTP', 'The cookie is not Secure.');

  seen.length = 0;
  await browser.page('https://evil.test').submit(`${SHOP}/login`, { email: 'x' });
  t.ok(!seen.some((r) => r.method === 'POST' && r.cookie.includes(NAME)), 'A form on another site is sent without it', 'The cookie went along with a POST from evil.test.');
  const fromMail = await browser.page('https://mail.test').click(`${SHOP}/me`);
  t.status(fromMail, 200, 'A link in a mail still finds the user signed in', 'This SameSite value keeps the cookie back even for a normal link.');

  const forged = await Promise.all(['u1', 'u2', 'made-up'].map((v) => server.http.get('/me').set('Cookie', `${NAME}=${v}`)));
  t.equal(forged.map((r) => r.status), [401, 401, 401], 'A made-up cookie value is refused', 'Anybody can write a user’s id into a cookie.');
  t.status(await server.http.get('/me'), 401, 'No cookie: 401');
  const wrong = await signIn('asha@example.test', 'papaya');
  t.ok(wrong.res.status === 401 && !wrong.cookie, 'A wrong password gets 401 and no cookie');
}
