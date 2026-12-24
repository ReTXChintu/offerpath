export default async function check(ctx, t) {
  const mod = await ctx.load(['transfer']);
  const wallets = ctx.db.collection('wallets');
  const transfers = ctx.db.collection('transfers');
  const reset = async () => {
    await wallets.deleteMany({});
    await transfers.deleteMany({});
    await wallets.insertMany([
      { _id: 'w1', owner: 'Meera', balance: 500 },
      { _id: 'w2', owner: 'Kabir', balance: 100 },
    ]);
  };
  // Create the collections first: a transaction can't create one on an older server.
  await reset();
  const balances = async () => Object.fromEntries((await wallets.find().toArray()).map((w) => [w._id, w.balance]));

  await ctx.call('transfer(w1 → w2, 200) runs', () => mod.transfer(ctx.client, ctx.db, 'w1', 'w2', 200));
  t.equal(await balances(), { w1: 300, w2: 300 }, 'A transfer moves the money');
  t.equal(await transfers.countDocuments({ fromId: 'w1', toId: 'w2', amount: 200 }), 1, 'It records the transfer');

  await reset();
  const noMoney = await ctx.attempt(() => mod.transfer(ctx.client, ctx.db, 'w2', 'w1', 1000));
  t.equal(noMoney.error?.message ?? 'no error', 'Not enough money', 'Too little money throws "Not enough money"');
  t.equal(await balances(), { w1: 500, w2: 100 }, 'Nothing changes when there is not enough money');

  await reset();
  const noWallet = await ctx.attempt(() => mod.transfer(ctx.client, ctx.db, 'w1', 'w9', 50));
  t.equal(noWallet.error?.message ?? 'no error', 'No such wallet', 'A missing target throws "No such wallet"');
  const after = await balances();
  t.equal(after, { w1: 500, w2: 100 }, 'A failed transfer changes no balance', after.w1 === 450 ? 'w1 lost 50 although the transfer failed: the debit was not rolled back. Put every write in one transaction, each with the session.' : undefined);
  t.equal(await transfers.countDocuments(), 0, 'A failed transfer records nothing');

  await reset();
  const runs = await Promise.all(Array.from({ length: 5 }, () => ctx.attempt(() => mod.transfer(ctx.client, ctx.db, 'w1', 'w2', 150), 15_000)));
  const done = runs.filter((r) => !r.error).length;
  const end = await balances();
  t.ok(end.w1 >= 0, 'Five transfers at once never make a balance negative', `w1 ended at ${end.w1}. Checking the balance first and writing later is a race: put the balance condition in the debit's filter.`);
  t.equal({ done, ...end }, { done: 3, w1: 50, w2: 550 }, 'Exactly 3 of 5 transfers of 150 from 500 succeed');
  t.equal(await transfers.countDocuments(), done, 'One transfer record per successful transfer');
}
