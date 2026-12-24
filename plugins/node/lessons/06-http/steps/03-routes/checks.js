async function call(base, path, init) {
  const res = await fetch(base + path, init);
  const text = await res.text();
  let body = text;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, allow: res.headers.get('allow'), text, body };
}
const post = (text) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });

export default async function check(ctx, t) {
  const mod = await ctx.load(['buildServer']);
  if (!mod) return;
  const { url, close } = await ctx.listen(mod.buildServer());
  const go = (path, init) => ctx.timeout(call(url, path, init), 3000, `${init?.method ?? 'GET'} ${path} got no response. Does every path end the response?`);
  try {
    for (const text of ['one', 'two', 'three']) await go('/notes', post(text));
    const limited = await go('/notes?limit=2');
    t.equal(limited.body, [{ id: 1, text: 'one' }, { id: 2, text: 'two' }], 'GET /notes?limit=2 gives the first 2',
      limited.status === 404 ? 'GET /notes?limit=2 was a 404: req.url includes the query string. Route on the pathname of a URL object.' : undefined);
    t.equal((await go('/notes')).body.length, 3, 'GET /notes without a limit gives all 3');
    t.equal((await go('/notes?limit=abc')).body.length, 3, 'A bad limit is ignored');
    const one = await go('/notes/2');
    t.equal([one.status, one.body], [200, { id: 2, text: 'two' }], 'GET /notes/2 gives note 2');
    const gone = await go('/notes/99');
    t.equal([gone.status, gone.body], [404, { error: 'Not found' }], 'GET /notes/99 is 404');
    const del = await go('/notes/2', { method: 'DELETE' });
    t.equal([del.status, del.text], [204, ''], 'DELETE /notes/2 is 204 with an empty body');
    t.equal((await go('/notes/2')).status, 404, 'After the delete, note 2 is gone');
    t.equal((await go('/notes/2', { method: 'DELETE' })).status, 404, 'Deleting it again is 404');
    const put = await go('/notes/1', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    t.equal(put.status, 405, 'PUT /notes/1 is 405 Method Not Allowed', put.status === 404 ? 'The path exists, only the method is wrong: that is 405, not 404.' : undefined);
    t.equal(put.allow, 'GET, DELETE', 'The 405 has the header Allow: GET, DELETE');
    t.equal((await go('/other')).status, 404, 'Unknown paths are still 404');
  } finally {
    await close();
  }
}
