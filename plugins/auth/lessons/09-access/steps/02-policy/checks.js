const EXPECTED = {
  viewer: { published: 'read' },
  editor: { draft: 'read edit', published: 'read edit', archived: 'read' },
  admin: { draft: 'read edit delete publish', published: 'read edit delete publish', archived: 'read delete publish' },
};
const ACTIONS = ['read', 'edit', 'delete', 'publish'];

export default async function check(ctx, t) {
  const mod = await ctx.load(['can']);
  if (!mod) return;
  const user = (role, over = {}) => ({ id: 'u1', tenantId: 'acme', role, suspended: false, ...over });
  const doc = (status, over = {}) => ({ tenantId: 'acme', ownerId: 'u9', status, ...over });
  const ask = (...args) => {
    try {
      return mod.can(...args);
    } catch (e) {
      return `threw: ${e.message}`;
    }
  };

  for (const role of Object.keys(EXPECTED)) {
    const wrong = [];
    for (const status of ['draft', 'published', 'archived'])
      for (const action of ACTIONS) {
        const want = (EXPECTED[role][status] ?? '').split(' ').includes(action);
        const got = ask(user(role), action, doc(status));
        if (got !== want) wrong.push(`${action} a document that is ${status}: expected ${want}, got ${ctx.show(got)}`);
      }
    t.ok(!wrong.length, `The rules for ${role === 'viewer' ? 'a' : 'an'} ${role}, in all 12 cases`, wrong[0]);
  }
  t.equal([ask(user('editor'), 'delete', doc('draft', { ownerId: 'u1' })), ask(user('editor'), 'delete', doc('published', { ownerId: 'u1' })), ask(user('viewer'), 'read', doc('draft', { ownerId: 'u1' }))], [true, false, false], 'Editors delete their own drafts, and only drafts');
  const other = ['viewer', 'editor', 'admin'].flatMap((r) => ACTIONS.map((a) => ask(user(r, { tenantId: 'globex', id: 'u9' }), a, doc('published'))));
  t.ok(other.every((v) => v === false), 'Nobody reaches into another tenant, not even an admin or the owner', 'An admin of Globex can work with the documents of Acme.');
  t.equal(ask(user('admin', { suspended: true }), 'read', doc('published')), false, 'A suspended admin gets nothing');
  t.equal([ask(user('auditor'), 'read', doc('published')), ask(user('admin'), 'export', doc('published')), ask(user(undefined), 'read', doc('published')), ask(user('constructor'), 'read', doc('published'))], [false, false, false, false], 'An unknown role or action is a no', 'The function should end with a no, and only rules say yes.');
  t.equal([ask(null, 'read', doc('published')), ask(undefined, 'read', doc('published')), ask(user('admin'), 'read', null)], [false, false, false], 'No user or no document is a no, not a crash');
  t.equal(ask({ id: 'u1', role: 'admin' }, 'read', { ownerId: 'u1', status: 'published' }), false, 'Two missing tenants are not the same tenant');
}
