export default async function check(ctx, t) {
  const mod = await ctx.load(['addAddress', 'userProfile']);
  const users = ctx.db.collection('users');
  const user = await users.findOne({}, { skip: 10 });
  await users.updateOne({ _id: user._id }, { $unset: { addresses: '' } });
  const homes = ['Home', 'Office', 'Parents', 'Gym'].map((label, i) => ({ label, line: `${i + 1} Main Road` }));
  for (const a of homes) await ctx.call(`addAddress('${a.label}') runs`, () => mod.addAddress(ctx.db, user._id, a));
  const saved = (await users.findOne({ _id: user._id })).addresses ?? [];
  t.equal(saved.map((a) => a.label), ['Office', 'Parents', 'Gym'], 'Only the 3 newest addresses stay', saved.length > 3 ? `There are ${saved.length} addresses: the list grows forever. Slice it in the same push.` : undefined);

  const calls = [];
  const onStart = (e) => { if (e.databaseName === ctx.db.databaseName && e.commandName !== 'getMore') calls.push(e.commandName); };
  ctx.client.on('commandStarted', onStart);
  const profile = await ctx.call('userProfile runs', () => mod.userProfile(ctx.db, user._id));
  ctx.client.off('commandStarted', onStart);
  t.equal(calls, ['aggregate'], 'One aggregation, one round trip', `Your code sent ${calls.join(', ')}. Build the profile with one aggregate and a $lookup.`);
  const want = await ctx.db.collection('orders').find({ userId: user._id }, { projection: { total: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(3).toArray();
  t.equal(profile?.name, user.name, 'It has the name');
  t.equal(profile?.addresses?.map((a) => a.label), ['Office', 'Parents', 'Gym'], 'It has the addresses');
  t.equal(profile?.lastOrders, want, 'lastOrders: the 3 newest orders with _id, total and createdAt', profile?.lastOrders?.length > 3 ? `It has ${profile.lastOrders.length} orders. Sort newest first and limit to 3 inside the lookup.` : undefined);
  const missing = await ctx.call('userProfile for a missing user', () => mod.userProfile(ctx.db, new ctx.ObjectId()));
  t.equal(missing, null, 'A missing user gives null');
}
