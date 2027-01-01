export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const claims = {
    reader: { sub: 'u1', scope: 'notes:read' },
    both: { sub: 'u1', scope: 'profile notes:read notes:write' },
    metadata: { sub: 'u1', scope: 'notes:read-metadata notes:writeback' },
    bare: { sub: 'u1' },
  };
  const notes = new Map([
    ['n1', { id: 'n1', ownerId: 'u1', text: 'milk' }],
    ['n2', { id: 'n2', ownerId: 'u2', text: 'the surprise party' }],
    ['n3', { id: 'n3', ownerId: 'u1', text: 'bread' }],
  ]);
  const { http } = await ctx.serve(
    mod.createApp({
      notes,
      verify: async (token) => {
        if (!Object.hasOwn(claims, String(token))) throw new Error('bad signature');
        return claims[token];
      },
    }),
  );
  const as = (req, token) => (token ? req.set('Authorization', `Bearer ${token}`) : req);

  const list = await as(http.get('/notes'), 'reader');
  t.status(list, 200, 'notes:read may list');
  t.equal(Array.isArray(list.body) ? list.body.map((n) => n.id) : list.body, ['n1', 'n3'], 'The list holds only the caller’s notes', 'It also shows the notes of other users.');
  const denied = await as(http.delete('/notes/n1'), 'reader');
  t.status(denied, 403, 'Deleting without notes:write: 403', 'The token is good, so the caller is known. Signing in again would not help.');
  const header = denied.headers['www-authenticate'] ?? '';
  t.ok(/insufficient_scope/.test(header) && /scope="notes:write"/.test(header), 'The header names the missing scope', `It is ${ctx.show(header)}.`);
  t.equal([(await as(http.get('/notes'), 'metadata')).status, (await as(http.delete('/notes/n1'), 'metadata')).status], [403, 403], 'notes:read-metadata is another scope than notes:read', 'You searched for a piece of the text.');
  t.status(await as(http.get('/notes'), 'bare'), 403, 'A token without any scope: 403');
  t.equal([(await http.get('/notes')).status, (await as(http.get('/notes'), 'forged')).status], [401, 401], 'No token or a bad one: 401');
  t.status(await as(http.delete('/notes/n2'), 'both'), 404, 'The scope doesn’t open somebody else’s note: 404', 'The user allowed the app to write notes. This isn’t the user’s note.');
  t.ok(notes.has('n2'), 'And it is still there');
  t.status(await as(http.delete('/notes/n1'), 'both'), 204, 'The caller’s own note can be deleted');
  t.status(await as(http.delete('/notes/n1'), 'both'), 404, 'A note that is gone: 404');
}
