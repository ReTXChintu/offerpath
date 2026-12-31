export default async function check(ctx, t) {
  const { watchFailures, retryFailed } = await ctx.load(['watchFailures', 'retryFailed']);
  const { UnrecoverableError, Worker } = await import('bullmq');
  const queue = await ctx.queue('sync');
  let repaired = false;
  const ran = [];
  const worker = new Worker('sync', async (job) => {
    ran.push(job.name);
    if (repaired) return 'ok';
    if (job.name === 'flaky' && job.attemptsMade < 2) throw new Error('timeout');
    if (job.name === 'broken') throw new Error('partner is down');
    if (job.name === 'wrong') throw new UnrecoverableError('unknown customer');
    if (job.name === 'plain') throw new Error('no second try');
    return 'ok';
  }, { connection: ctx.connection });
  worker.on('error', () => undefined);
  const alerts = [];
  await ctx.call('watchFailures runs', () => watchFailures(worker, (a) => void alerts.push(a)));

  const again = { attempts: 3, backoff: { type: 'fixed', delay: 5 } };
  const jobs = [];
  for (const [name, opts] of [['flaky', again], ['broken', again], ['wrong', again], ['plain', {}], ['broken', again]]) jobs.push(await queue.add(name, {}, opts));
  await ctx.until(async () => (await Promise.all(jobs.map((j) => j.getState()))).every((s) => ['completed', 'failed'].includes(s)), 5000);
  await ctx.sleep(30);

  t.equal(alerts.filter((a) => a.name === 'flaky').length, 0, 'A job that works at the third attempt gives no alert', 'Somebody was woken up at night for an error that repaired itself.');
  t.equal(alerts.filter((a) => a.name === 'broken').map((a) => a.id).sort(), [jobs[1].id, jobs[4].id].sort(), 'A job that failed three times gives one alert, not three');
  t.equal(alerts.find((a) => a.id === jobs[1].id), { name: 'broken', id: jobs[1].id, reason: 'partner is down' }, 'With its name, its id and the reason');
  t.equal(alerts.filter((a) => a.name === 'wrong'), [{ name: 'wrong', id: jobs[2].id, reason: 'unknown customer' }], 'An unrecoverable error gives an alert after the first attempt', 'The job failed for good at its first attempt, and nobody was told.');
  t.equal(alerts.filter((a) => a.name === 'plain').length, 1, 'So does a job without the option `attempts`');

  repaired = true;
  ran.length = 0;
  t.equal(await ctx.call('retryFailed runs', () => retryFailed(queue, 'broken')), 2, 'Two failed jobs named `broken` go back');
  await ctx.until(async () => (await jobs[1].getState()) === 'completed' && (await jobs[4].getState()) === 'completed', 3000);
  t.equal(ran, ['broken', 'broken'], 'They run again, and only they', `These ran: ${ran.join(', ')}.`);
  t.equal(await Promise.all([jobs[2], jobs[3]].map((j) => j.getState())), ['failed', 'failed'], 'Other failed jobs stay where they are');
  t.equal(await ctx.call('Nothing to retry', () => retryFailed(queue, 'broken')), 0, 'Nothing left with this name: 0');
  await worker.close();
}
