async function call(base, path, init) {
  const res = await fetch(base + path, init);
  const text = await res.text();
  let body = text;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, type: res.headers.get('content-type') ?? '', body };
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['buildServer']);
  if (!mod) return;
  const server = mod.buildServer();
  if (!server || typeof server.listen !== 'function') return t.fail('buildServer returns a server', 'Return the server from http.createServer, without calling listen.');
  const { url, close } = await ctx.listen(server);
  try {
    const h = await ctx.timeout(call(url, '/health'), 3000, 'GET /health got no response. Does every path end the response?');
    t.equal(h.status, 200, 'GET /health is 200');
    t.equal(h.body, { status: 'ok' }, 'GET /health sends {"status":"ok"}');
    t.ok(h.type.startsWith('application/json'), 'GET /health says Content-Type: application/json', `Content-Type was "${h.type}".`);
    const n = await ctx.timeout(call(url, '/nope'), 3000, 'GET /nope got no response.');
    t.equal(n.status, 404, 'An unknown path is 404', n.status === 200 ? 'Every path answers 200. Only GET /health should; the rest is 404.' : undefined);
    t.equal(n.body, { error: 'Not found' }, 'The 404 body is {"error":"Not found"}');
    t.ok(n.type.startsWith('application/json'), 'The 404 is JSON too', `Content-Type was "${n.type}".`);
    const p = await ctx.timeout(call(url, '/health', { method: 'POST' }), 3000, 'POST /health got no response.');
    t.equal(p.status, 404, 'POST /health is not the health route (404)');
  } finally {
    await close();
  }
}
