import cookieParser from 'cookie-parser';
import express from 'express';

const API = 'https://api.shop.test';
const APP = 'https://app.shop.test';

export default async function check(ctx, t) {
  const mod = await ctx.load(['cors']);
  if (!mod) return;
  const app = express();
  const seen = [];
  app.use(mod.cors({ origins: [APP, 'https://admin.shop.test'], methods: ['GET', 'POST', 'PATCH'], headers: ['content-type', 'x-request-id'] }));
  app.use(express.json());
  app.use(cookieParser());
  app.use((req, res, next) => {
    seen.push(req.method);
    if (req.cookies.sid !== 's1') return res.status(401).json({ error: 'not signed in' });
    next();
  });
  app.get('/me', (_req, res) => res.vary('Accept-Encoding').json({ name: 'Asha', iban: 'XX00 0000' }));
  app.patch('/me', (req, res) => res.json({ ...req.body, saved: true }));
  const server = await ctx.serve(app);
  const browser = ctx.browser();
  browser.site(API, server);
  browser.plant(API, 'sid=s1; Path=/; Secure; HttpOnly; SameSite=None');
  const from = (origin, options) => browser.page(origin).fetch(`${API}/me`, { credentials: 'include', ...options });

  const read = await from(APP);
  t.ok(read.readable && read.body?.name === 'Asha', 'app.shop.test may read, with the cookie', `The browser says: ${read.why ?? `status ${read.status}`}.`);
  const patch = await from(APP, { method: 'PATCH', body: { name: 'Asha R' }, headers: { 'x-request-id': '1' } });
  t.ok(patch.readable && patch.body?.saved, 'It may also send a PATCH with JSON', `The browser says: ${patch.why ?? `status ${patch.status}`}. The preflight has no cookie, so it must be answered before the login check.`);
  t.ok((await from('https://admin.shop.test')).readable, 'The second origin on the list works too');

  const evil = await from('https://evil.test');
  t.ok(!evil.readable, 'evil.test may not read the user’s data', 'The answer allows every origin that asks, with cookies. Any website can read this user’s account.');
  const similar = [];
  for (const o of ['https://app.shop.test.evil.test', 'https://evilapp.shop.test', 'http://app.shop.test', 'https://app.shop.test:8443']) if ((await from(o)).readable) similar.push(o);
  t.equal(similar, [], 'Neither may an origin that only looks similar');
  seen.length = 0;
  const evilPatch = await from('https://evil.test', { method: 'PATCH', body: { name: 'x' } });
  t.ok(!evilPatch.sent && !seen.includes('PATCH'), 'A PATCH from evil.test is never sent');

  const get = (origin) => (origin ? server.http.get('/me').set('Origin', origin) : server.http.get('/me')).set('Cookie', 'sid=s1');
  const nul = await get('null');
  t.equal(nul.headers['access-control-allow-origin'], undefined, 'The origin "null" gets no permission');
  const [good, bad, none] = [await get(APP), await get('https://evil.test'), await get()];
  t.equal([bad.status, none.status], [200, 200], 'A request without permission still gets its normal answer', 'CORS is the browser’s decision. Don’t block requests here.');
  t.ok([good, bad, none].every((r) => /\borigin\b/i.test(r.headers.vary ?? '')), 'Every answer says Vary: Origin', 'Without it, a cache can hand the answer for one origin to another.');
  t.equal([bad, none].map((r) => r.headers['access-control-allow-origin']), [undefined, undefined], 'Other origins get no Access-Control-Allow-Origin at all');
  const pre = await server.http.options('/me').set('Origin', APP).set('Access-Control-Request-Method', 'PATCH');
  t.status(pre, 204, 'The preflight gets 204');
}
