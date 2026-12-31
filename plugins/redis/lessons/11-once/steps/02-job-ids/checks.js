export default async function check(ctx, t) {
  const one = await ctx.load(['planReminder', 'cancelReminder']);
  const two = await ctx.another(['planReminder', 'cancelReminder']);
  const { Worker } = await import('bullmq');
  const queue = await ctx.queue('reminders');
  const planned = async (orderId) => (await queue.getJobs(['delayed', 'waiting'])).filter((j) => j.data.orderId === orderId);

  await ctx.call('planReminder runs', () => one.planReminder(queue, 42));
  const [job] = await planned(42);
  t.equal([job?.name, job?.delay], ['remind', 86_400_000], 'A job `remind` is planned, in 24 hours');
  await ctx.call('Planned again', () => one.planReminder(queue, 42));
  await two.planReminder(queue, 42);
  await Promise.all([one.planReminder(queue, 43), two.planReminder(queue, 43)]);
  t.equal([(await planned(42)).length, (await planned(43)).length], [1, 1], 'Planned again, also on another server: still one per order', 'There are several reminders for one order. A Map in memory knows nothing about the other server.');

  t.equal(await ctx.call('cancelReminder runs', () => two.cancelReminder(queue, 42)), true, 'The customer pays, another server cancels: true');
  t.equal([(await planned(42)).length, (await planned(43)).length], [0, 1], 'That reminder is gone, the other one stays');
  t.equal(await ctx.call('Cancelled again', () => one.cancelReminder(queue, 42)), false, 'Nothing left to cancel: false');
  await one.planReminder(queue, 42);
  t.equal((await planned(42)).length, 1, 'After cancelling, a reminder can be planned again');

  const sent = [];
  const worker = new Worker('reminders', async (j) => {
    sent.push(j.data.orderId);
    if (j.data.orderId === 43) throw new Error('no address');
  }, { connection: ctx.connection });
  worker.on('error', () => undefined);
  await Promise.all([...(await planned(42)), ...(await planned(43))].map((j) => j.promote()));
  await ctx.until(async () => sent.length === 2 && (await queue.getActiveCount()) === 0, 3000);
  t.equal(sent.sort(), [42, 43], 'When the time has come, each is sent once');
  t.equal(await one.cancelReminder(queue, 42), false, 'A reminder that was sent can’t be cancelled any more');
  await one.planReminder(queue, 42);
  await one.planReminder(queue, 43);
  t.equal([(await planned(42)).length, (await planned(43)).length], [1, 1], 'After it was sent (or has failed), a new one can be planned', '`add` did nothing, without an error: the finished job is still there, and it has this id.');
  await worker.close();
}
