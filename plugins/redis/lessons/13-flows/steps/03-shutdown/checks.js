export default async function check(ctx, t) {
  const { createShutdown } = await ctx.load(['createShutdown']);
  const { Queue, Worker } = await import('bullmq');

  const setUp = async (name, work, graceMs) => {
    const log = [];
    const admin = await ctx.queue(name);
    const queue = new Queue(name, { connection: ctx.connection });
    const db = {
      open: true,
      closed: 0,
      async save(what) {
        if (!db.open) throw new Error('the database connection is closed');
        log.push(`saved ${what}`);
      },
      async close() {
        db.open = false;
        db.closed++;
        log.push('db closed');
      },
    };
    const worker = new Worker(name, async (job) => {
      log.push(`start ${job.name}`);
      await work();
      await db.save(job.name);
    }, { connection: ctx.connection, concurrency: 2 });
    for (const x of [queue, worker]) x.on('error', () => undefined);
    for (const n of ['a', 'b', 'c', 'd']) await admin.add(n, {});
    await ctx.until(() => log.length >= 2, 4000);
    return { log, admin, db, queue, worker, shutdown: await ctx.call('createShutdown runs', () => createShutdown({ worker, queue, db, graceMs })) };
  };

  const one = await setUp('calm', () => ctx.sleep(300), 5000);
  if (!t.ok(typeof one.shutdown === 'function', 'It returns a function')) return;
  const both = await ctx.call('shutdown runs', () => Promise.all([one.shutdown(), one.shutdown()]), 4500);
  t.equal(one.log.filter((l) => l.startsWith('saved')).sort(), ['saved a', 'saved b'], 'The two running jobs finish their work', `This happened: ${one.log.join(', ')}. What do the running jobs still need when you close it?`);
  t.equal(await Promise.all([one.admin.getCompletedCount(), one.admin.getFailedCount()]), [2, 0], 'And they are completed, not failed');
  t.equal(await one.admin.getWaitingCount(), 2, 'The other two are not started: they wait for the next process');
  t.equal(one.log.at(-1), 'db closed', 'The database is closed last');
  t.equal(both, ['clean', 'clean'], 'It resolves with "clean", for both callers');
  t.equal(one.db.closed, 1, 'Called twice, it closes the database once', `The database was closed ${one.db.closed} times.`);
  t.ok(one.queue.closing, 'The queue is closed too', 'Its connection is still open, and keeps the process alive.');

  const two = await setUp('stuck', () => new Promise(() => {}), 200);
  const started = Date.now();
  const forced = await ctx.attempt(() => two.shutdown(), 3000);
  const took = Date.now() - started;
  t.equal(forced.value, 'forced', 'A job that hangs: after graceMs it resolves with "forced"', forced.stuck ? 'It waits for the hanging job for ever. The platform will kill the process, and the connections were never closed.' : forced.message);
  t.ok(!forced.stuck && took >= 180, 'It does give the jobs the time they have', `It gave up after ${took} ms.`);
  t.equal([two.db.closed, Boolean(two.queue.closing)], [1, true], 'And database and queue are closed anyway');
}
