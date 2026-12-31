import express from 'express';

export default async function check(ctx, t) {
  const mod = await ctx.load(['securityHeaders']);
  if (!mod) return;
  const app = express();
  app.use(mod.securityHeaders());
  // A page with a real hole: q goes into the HTML as it is.
  app.get('/', (req, res) =>
    res.send(`<!doctype html><html><body><p>Results for ${req.query.q ?? ''}</p><script nonce="${res.locals.nonce}">start()</script><script nonce="${res.locals.nonce}" src="/app.js"></script></body></html>`),
  );
  const { http } = await ctx.serve(app, { quiet: true });
  const open = async (q = '') => {
    const res = await http.get(`/?q=${encodeURIComponent(q)}`);
    return { res, page: ctx.page(res.text, { csp: res.headers['content-security-policy'] }), policy: ctx.page('', { csp: res.headers['content-security-policy'] }).policy ?? {} };
  };

  const first = await open();
  const { res, page, policy } = first;
  if (!t.ok(res.headers['content-security-policy'], 'There is a Content-Security-Policy', 'The header is missing.')) return;
  t.ok(page.scripts.length === 2 && page.scripts.every((s) => s.runs), 'The page’s own two scripts run', 'The browser would block a script that has the nonce. Is the same nonce in the header and in res.locals?');
  const attacks = ['<script>steal()</script>', '<img src=x onerror="steal()">', '<a href="javascript:steal()">x</a>', '<script src="https://evil.test/x.js"></script>', '<script src="/uploads/evil.txt"></script>'];
  const through = [];
  for (const attack of attacks) if ((await open(attack)).page.scripts.some((s) => s.runs && /steal|evil/.test(s.code))) through.push(attack);
  t.equal(through, [], 'None of five injected scripts runs', `The policy lets this one run: ${through[0]}`);
  const nonce = (r) => r.page.scripts.length && /'nonce-([^']+)'/.exec(r.res.headers['content-security-policy'])?.[1];
  const [a, b] = [nonce(first), nonce(await open())];
  t.ok(a && b && a !== b && a.length >= 16, 'The nonce is new for every response', 'The attacker reads the nonce in one page and writes it into the next injection.');
  t.equal([policy['object-src'] ?? policy['default-src'], policy['base-uri']], [["'none'"], ["'none'"]], 'No plugins and no <base>');
  t.equal(policy['frame-ancestors'], ["'none'"], 'Nobody can put the page into a frame', 'frame-ancestors has no fallback to default-src.');
  const hsts = Number(/max-age="?(\d+)/i.exec(res.headers['strict-transport-security'] ?? '')?.[1] ?? 0);
  t.ok(hsts >= 31_536_000, 'HTTPS only, for at least a year', hsts ? `max-age is ${hsts} seconds.` : 'Strict-Transport-Security is missing.');
  t.equal(res.headers['x-content-type-options'], 'nosniff', 'nosniff is set');
  t.ok(['strict-origin-when-cross-origin', 'strict-origin', 'same-origin', 'no-referrer', 'origin', 'origin-when-cross-origin'].includes(res.headers['referrer-policy']), 'The Referrer-Policy keeps paths away from other sites', `It is ${ctx.show(res.headers['referrer-policy'])}.`);
  t.equal(res.headers['x-powered-by'], undefined, 'X-Powered-By is gone');
}
