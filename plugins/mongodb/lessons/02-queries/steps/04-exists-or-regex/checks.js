export default async function check(ctx, t) {
  const mod = await ctx.load(['inactiveOrTeam', 'namesStartingWith']);
  const users = ctx.db.collection('users');
  // One user with lastLoginAt: null, to tell $exists apart from equality with null.
  await users.insertOne({ name: 'Nil Null', email: 'aaa.null@example.com', plan: 'free', lastLoginAt: null });
  const expected = (await users.find({ $or: [{ lastLoginAt: { $exists: false } }, { plan: 'team' }] }).sort({ email: 1 }).toArray()).map((u) => u.email);
  const got = await ctx.call('inactiveOrTeam runs', () => mod.inactiveOrTeam(ctx.db));
  if (!Array.isArray(got)) return t.fail('inactiveOrTeam returns an array', `It returned ${ctx.show(got)}.`);
  t.ok(got.every((e) => typeof e === 'string'), 'It returns emails as strings', 'Return an array of email strings, not documents.');
  t.ok(!got.includes('aaa.null@example.com'), 'A user with lastLoginAt: null has logged-in data', 'The user whose lastLoginAt is null came back. Equality with null also matches null values; ask whether the field exists.');
  t.equal(got.length, expected.length, `${expected.length} users never logged in or are on team`, got.length < expected.length / 2 ? 'Too few: both conditions in one filter mean AND. You need OR.' : undefined);
  t.equal(got, expected, 'The right emails, sorted');

  await users.insertMany([
    { name: 'A.J. Kapoor', email: 'aj@example.com' },
    { name: 'AXJ Bot', email: 'axj@example.com' },
    { name: 'Dr (Sam) Roy', email: 'sam@example.com' },
  ]);
  const ara = await ctx.call("namesStartingWith('Ara') runs", () => mod.namesStartingWith(ctx.db, 'Ara'));
  const want = (await users.find({ name: /^Ara/ }).sort({ name: 1 }).toArray()).map((u) => u.name);
  t.equal(ara, want, "namesStartingWith('Ara') finds names that start with Ara", Array.isArray(ara) && ara.length > want.length ? 'Too many names: anchor the pattern at the start, and keep it case sensitive.' : undefined);
  t.equal(await ctx.call("namesStartingWith('A.J') runs", () => mod.namesStartingWith(ctx.db, 'A.J')), ['A.J. Kapoor'], "A dot in the prefix matches only a dot", 'A dot in a regex means "any character", so AXJ Bot matched too. Escape the input.');
  const paren = await ctx.attempt(() => mod.namesStartingWith(ctx.db, 'Dr ('));
  t.equal(paren.error ? paren.message : paren.value, ['Dr (Sam) Roy'], 'A bracket in the prefix works', paren.error ? 'A "(" in the input broke the regex. Escape special characters before building it.' : undefined);
}
