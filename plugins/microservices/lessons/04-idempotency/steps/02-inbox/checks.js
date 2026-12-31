export default async function check(ctx, t) {
  const mod = await ctx.load(['onPaymentSucceeded']);
  if (!mod) return;
  const { db } = ctx.world();
  const handle = (event) => ctx.until(mod.onPaymentSucceeded({ db }, event));
  const balance = (id) => db.rows('points').find((r) => r.id === id)?.balance;

  if (!ctx.finished(t, await handle({ id: 'e1', customerId: 'asha', points: 10 }), 'The first event is handled')) return;
  await handle({ id: 'e2', customerId: 'asha', points: 5 });
  t.equal(balance('asha'), 15, 'Two events: 10 + 5 points');
  const again = await handle({ id: 'e1', customerId: 'asha', points: 10 });
  t.equal(balance('asha'), 15, 'The first event again: still 15');
  t.ok(!again.error, 'A repeat does not throw', `It threw: ${again.error && ctx.describe(again.error)}. A repeat is done already; an error makes the broker send it again for ever.`);

  const twice = { id: 'e3', customerId: 'ben', points: 20 };
  const both = await ctx.until(Promise.all([mod.onPaymentSucceeded({ db }, twice), mod.onPaymentSucceeded({ db }, twice)]));
  t.equal(balance('ben'), 20, 'Two copies at the same moment count once');
  t.ok(!both.error, 'Neither copy throws', `One threw: ${both.error && ctx.describe(both.error)}`);

  const writes = ['insert', 'update', 'upsert'];
  for (const op of writes) db.failNext(op, 'points');
  const event = { id: 'e4', customerId: 'chen', points: 7 };
  const broken = await handle(event);
  // The writes the code did not use are still waiting to fail: use them up.
  for (const op of writes) await db[op]('points', { id: 'x' }, {}).catch(() => {});
  await db.delete('points', 'x');
  t.equal(broken.error?.code, 'DB_DOWN', 'When the database fails, the error goes through', 'The error was swallowed, so the broker thinks the event is done.');
  await handle(event);
  t.equal(balance('chen'), 7, 'Delivered again after the failure, the points arrive',
    'The points are lost: the event id was saved without them, so the second delivery was skipped. Save both in one transaction.');
}
