export default async function check(ctx, t) {
  const mod = await ctx.load(['usersPage']);
  const all = await ctx.db.collection('users').find({}, { projection: { name: 1, createdAt: 1 } }).sort({ createdAt: -1, _id: -1 }).toArray();
  const ids = (rows) => (Array.isArray(rows) ? rows.map((r) => String(r._id)) : rows);
  const p1 = await ctx.call('usersPage(1, 10) runs', () => mod.usersPage(ctx.db, 1, 10));
  t.equal(ids(p1), ids(all.slice(0, 10)), 'Page 1 is the 10 newest users', Array.isArray(p1) && String(p1[0]?._id) === String(all[10]._id) ? 'Page 1 starts at the 11th user: page 1 should skip nothing.' : 'Page 1 is not the 10 newest users. Check the skip, and sort by createdAt then _id, both descending.');
  const p4 = await ctx.call('usersPage(4, 25) runs', () => mod.usersPage(ctx.db, 4, 25));
  t.equal(ids(p4), ids(all.slice(75, 100)), 'Page 4 of 25 is users 76 to 100', 'Page 4 has the wrong users. Users with the same createdAt must be ordered by _id descending too.');
  t.ok(Array.isArray(p4) && p4.every((u) => u.name && u.createdAt && !('email' in u)), 'Only name and createdAt (and _id)', 'Rows have other fields: keep the projection.');
  const last = await ctx.call('the last page runs', () => mod.usersPage(ctx.db, 13, 25));
  t.equal(Array.isArray(last) ? last.length : last, 0, 'A page past the end is empty');
}
