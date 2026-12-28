const UNDER_POST = /^\/posts\/:\w+\/comments\/?$/i;
const ONE = /^(\/posts\/:\w+)?\/comments\/:\w+\/?$/i;

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['api']);
  if (!mod) return;
  const a = mod.api || {};
  const c = a.create || {};
  const l = a.list || {};
  const e = a.edit || {};
  const r = a.remove || {};
  const M = (x) => String(x || '').toUpperCase();
  const verbInPath = (p) => /\/(get|create|add|edit|update|delete|remove)/i.test(String(p || ''));

  pick(t, M(c.method), 'POST', 'create: POST makes a new comment', { GET: 'GET must not change data. Creating is POST.' });
  t.ok(UNDER_POST.test(c.path || ''), 'create: the path is the post\'s comments collection', verbInPath(c.path) ? `"${c.path}" has a verb in it. The method is the verb; the path is a noun, like the comments of a post.` : `Got "${c.path}". A comment belongs to a post: nest it under the post, with a plural noun.`);
  eq(t, c.status, 201, 'create: answers 201 Created', '200 means OK in general; a new resource answers 201 Created.');

  pick(t, M(l.method), 'GET', 'list: GET reads the comments');
  t.ok(UNDER_POST.test(l.path || ''), 'list: the same collection path as create', `Got "${l.path}". Listing and creating use the same collection path; the method tells them apart.`);
  pick(t, l.pagination, 'cursor', 'list: cursor pagination for comments that keep arriving', { offset: 'With an offset, a new comment shifts every page by one, so items repeat. Comments keep arriving: use a cursor.' }, ['cursor', 'offset']);

  pick(t, M(e.method), 'PATCH', 'edit: PATCH changes some fields', { POST: 'POST creates. Changing one field of an existing comment is a partial update.', PUT: 'PUT replaces the whole comment. Changing only the text is a partial update.' });
  t.ok(ONE.test(e.path || '') && !verbInPath(e.path), 'edit: the path names one comment, with no verb', `Got "${e.path}". Address the single comment by its id; the method says what happens.`);

  pick(t, M(r.method), 'DELETE', 'remove: DELETE removes it', { POST: 'There is a method made for removing a resource.' });
  t.ok(ONE.test(r.path || '') && !verbInPath(r.path), 'remove: the path names one comment, with no verb', `Got "${r.path}". The same path as edit; the method is the verb.`);
  eq(t, r.status, 204, 'remove: answers 204 No Content', 'A delete that worked has nothing to send back: 204 No Content.');
}
