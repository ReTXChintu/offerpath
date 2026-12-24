export default async function check(ctx, t) {
  const mod = await ctx.load(['recentOrders']);
  const conn = await ctx.connection();
  const queries = [];
  conn.set('debug', (collection, method) => queries.push(`${collection}.${method}`));
  const rows = await ctx.call('recentOrders(conn, 10) runs', () => mod.recentOrders(conn, 10));
  conn.set('debug', false);
  if (!Array.isArray(rows)) return t.fail('It returns an array', `It returned ${ctx.show(rows)}.`);
  const reads = queries.filter((q) => /\.(find|findOne|aggregate)$/.test(q));
  t.equal(reads.length, 2, '2 queries for 10 orders (no N+1)', `It ran ${reads.length} queries: ${reads.slice(0, 4).join(', ')}${reads.length > 4 ? ', …' : ''}. Fetching each user yourself is N+1; let populate fetch them all at once.`);
  const want = await ctx.db.collection('orders').find({}, { projection: { total: 1, status: 1, createdAt: 1, userId: 1 } }).sort({ createdAt: -1 }).limit(10).toArray();
  t.equal(rows.map((r) => String(r._id)), want.map((r) => String(r._id)), 'The 10 newest orders, newest first');
  t.ok(rows.every((r) => r && typeof r.save !== 'function' && r.constructor === Object), 'They are plain objects (lean)', 'These are Mongoose documents. For read-only data, end the query with lean.');
  const u = rows[0]?.userId;
  t.ok(u && typeof u === 'object' && typeof u.name === 'string', 'userId is populated with the user', 'userId is still an id. Populate the userId path.');
  t.ok(u && Object.keys(ctx.plain(u)).sort().join() === '_id,email,name', 'Only name and email of the user (and _id)', `The user has ${u ? Object.keys(ctx.plain(u)).join(', ') : 'nothing'}. Pass the field list to populate.`);
  t.ok(rows.every((r) => !('items' in r) && !('city' in r)), 'Only total, status, createdAt and userId of the order', 'The orders have extra fields like items. Select only the fields you need.');
  queries.length = 0;
  conn.set('debug', (collection, method) => queries.push(`${collection}.${method}`));
  await ctx.call('recentOrders(conn, 30) runs', () => mod.recentOrders(conn, 30));
  conn.set('debug', false);
  t.equal(queries.filter((q) => /\.(find|findOne|aggregate)$/.test(q)).length, 2, 'Still 2 queries for 30 orders');
}
