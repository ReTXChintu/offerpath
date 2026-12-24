async function call(base, path, init) {
  const res = await fetch(base + path, init);
  const text = await res.text();
  let body = text;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, location: res.headers.get('location'), body };
}
const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body });

export default async function check(ctx, t) {
  const mod = await ctx.load(['buildServer']);
  if (!mod) return;
  const { url, close } = await ctx.listen(mod.buildServer());
  const go = (path, init, what) => ctx.timeout(call(url, path, init), 3000, `${what} got no response. Does every path end the response? (There is no req.body without a framework.)`);
  try {
    const a = await go('/notes', post('{"text":"Buy milk"}'), 'POST /notes');
    t.equal(a.status, 201, 'POST /notes creates a note (201)', a.status === 500 || a.status === 0 ? 'The request failed. Remember: there is no req.body; read the body stream yourself.' : undefined);
    t.equal(a.body, { id: 1, text: 'Buy milk' }, 'The response is the new note with id 1');
    t.equal(a.location, '/notes/1', 'Location header: /notes/1');
    const b = await go('/notes', post('{"text":"Call Ravi"}'), 'POST /notes');
    t.equal(b.body, { id: 2, text: 'Call Ravi' }, 'The next note gets id 2');
    const list = await go('/notes', undefined, 'GET /notes');
    t.equal(list.body, [{ id: 1, text: 'Buy milk' }, { id: 2, text: 'Call Ravi' }], 'GET /notes lists both');
    const bad = await go('/notes', post('{"text": "oops"'), 'POST /notes with broken JSON');
    t.equal([bad.status, bad.body], [400, { error: 'Invalid JSON' }], 'Broken JSON: 400 {"error":"Invalid JSON"}');
    const empty = await go('/notes', post('{"text":"   "}'), 'POST /notes with an empty text');
    const missing = await go('/notes', post('{"title":"x"}'), 'POST /notes without text');
    const wrongType = await go('/notes', post('{"text":5}'), 'POST /notes with a number');
    t.equal([empty.status, missing.status, wrongType.status], [400, 400, 400], 'Blank, missing or non-string text: 400');
    t.equal(missing.body, { error: 'text is required' }, 'The 400 says {"error":"text is required"}');
    const big = await go('/notes', post(JSON.stringify({ text: 'x'.repeat(20_000) })), 'POST /notes with a big body');
    t.equal([big.status, big.body], [413, { error: 'Body too large' }], 'A body over 10 000 bytes: 413');
    const after = await go('/notes', undefined, 'GET /notes');
    t.equal(after.body.length, 2, 'Failed requests add no note');
    const health = await go('/health', undefined, 'GET /health');
    t.equal(health.status, 200, 'GET /health still works');
  } finally {
    await close();
  }
  const fresh = await ctx.listen(mod.buildServer());
  try {
    const l = await ctx.timeout(call(fresh.url, '/notes'), 3000, 'GET /notes got no response.');
    t.equal(l.body, [], 'Each server starts with no notes');
  } finally {
    await fresh.close();
  }
}
