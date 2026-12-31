const SHOP = 'https://shop.test';
const NAME = '__Host-sid';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const server = await ctx.serve(
    mod.createApp({ sessions: new Map(), checkPassword: async (_email, password) => (password === 'mango-42' ? { id: 'u1' } : null) }),
  );
  const open = () => {
    const browser = ctx.browser();
    browser.site(SHOP, server);
    const call = async (method, path, body) => {
      const r = await browser.page(SHOP).fetch(SHOP + path, { method, body });
      return { status: r.status, ...(typeof r.body === 'object' ? r.body : {}) };
    };
    return { browser, call, sid: () => browser.cookie(SHOP, NAME)?.value, login: () => call('POST', '/login', { email: 'asha@example.test', password: 'mango-42' }) };
  };

  const visitor = open();
  await visitor.call('POST', '/basket', { item: 'mug' });
  t.equal((await visitor.call('GET', '/me')).basket, ['mug'], 'A visitor has a basket before signing in');
  const before = visitor.sid();
  t.equal(await visitor.login(), { status: 200, userId: 'u1', basket: ['mug'] }, 'The basket comes along when they sign in');
  const after = visitor.sid();
  t.ok(after && after !== before, 'The login gives a new session id', 'The id is the same as before the login.');
  t.equal((await visitor.call('GET', '/me')).userId, 'u1', 'The new id is signed in');

  // The attack: a known id, planted in the victim's browser.
  const attacker = open();
  await attacker.call('GET', '/me');
  const victim = open();
  victim.browser.plant(SHOP, `${NAME}=${attacker.sid()}; Path=/; Secure`);
  await victim.login();
  t.equal((await attacker.call('GET', '/me')).userId, null, 'Fixation: the attacker’s planted id is not signed in afterwards', 'The attacker planted an id, the victim signed in, and now the attacker is signed in as the victim.');

  const chosen = open();
  chosen.browser.plant(SHOP, `${NAME}=chosen-by-the-attacker; Path=/; Secure`);
  await chosen.call('GET', '/me');
  t.ok(chosen.sid() && chosen.sid() !== 'chosen-by-the-attacker', 'An id the server never made is not adopted', 'The server started a session under an id that came from the client.');

  const old = await server.http.get('/me').set('Cookie', `${NAME}=${before}`);
  t.equal(old.body.userId, null, 'The id from before the login is dead');

  const copy = visitor.sid();
  t.status(await visitor.call('POST', '/logout'), 204, 'Logout answers 204');
  const replay = await server.http.get('/me').set('Cookie', `${NAME}=${copy}`);
  t.equal(replay.body.userId, null, 'After the logout, a copy of the id is worth nothing', 'The cookie is gone from this browser, but the session still exists on the server.');
  t.ok(visitor.sid() !== copy, 'The browser has forgotten the id too', 'The cookie is still there. Clear it with the same flags you set it with.');
}
