export default async function check(ctx, t) {
  const mod = await ctx.load(['usersAfter']);
  t.ok(!ctx.uses(/\.skip\s*\(/), 'No skip', 'Keyset pagination filters on the last item instead of skipping. Remove skip.');
  const users = ctx.db.collection('users');
  const expected = (await users.find().sort({ createdAt: -1, _id: -1 }).toArray()).map((u) => String(u._id));
  const seen = [];
  let after = null;
  let pages = 0;
  let shape = true;
  while (pages < 80) {
    const page = await ctx.call(`page ${pages + 1} runs`, () => mod.usersAfter(ctx.db, after, 7));
    pages++;
    if (!page || !Array.isArray(page.items)) {
      shape = false;
      break;
    }
    seen.push(...page.items.map((u) => String(u._id)));
    if (pages === 2) {
      // A new user signs up while someone scrolls: it must not shift the next pages.
      await users.insertOne({ name: 'New Person', email: 'new@example.com', createdAt: new Date('2027-01-01') });
    }
    if (!page.next) break;
    after = page.next;
  }
  if (!shape) return t.fail('It returns { items, next }', 'Return an object with an items array and a next cursor.');
  t.equal(new Set(seen).size, seen.length, 'No user shows up twice');
  const missing = expected.filter((id) => !seen.includes(id)).length;
  t.equal(missing, 0, 'Every user shows up', `${missing} users never showed up. When the last user of a page shares its createdAt with others, the ones with a smaller _id must still come next.`);
  t.equal(seen.slice(0, expected.length), expected, 'Newest first, then by _id');
  const lastPage = await ctx.call('a short last page runs', () => mod.usersAfter(ctx.db, null, 1000));
  t.equal(lastPage && 'next' in lastPage ? lastPage.next : 'missing', null, 'next is null when a page is not full', 'The last page has fewer items than asked, so next should be null.');
}
