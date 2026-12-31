export default async function check(ctx, t) {
  const one = await ctx.load(['syncSchedules']);
  const two = await ctx.another(['syncSchedules']);
  const queue = await ctx.queue('reports');
  const second = await ctx.queue('reports');
  const keys = async () => (await queue.getJobSchedulers()).map((s) => s.key).sort();
  const nextRun = async (id) => (await queue.getDelayed()).filter((j) => j.name === id);
  const daily = { id: 'daily-report', pattern: '0 8 * * *', data: { kind: 'sales' } };
  const weekly = { id: 'weekly-cleanup', pattern: '30 6 * * 1', data: { keepDays: 30 } };

  await ctx.call('syncSchedules runs', () => one.syncSchedules(queue, [daily, weekly]));
  t.equal(await keys(), ['daily-report', 'weekly-cleanup'], 'There is a scheduler for each entry of the list');
  const [job] = await nextRun('daily-report');
  t.equal([job?.data, job?.opts.attempts], [{ kind: 'sales' }, 3], 'The next daily job is waiting, with its data and 3 attempts');
  const at = job && new Date(job.timestamp + job.delay);
  t.equal(at && `${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')}`, '02:30', 'It runs at 08:00 in Kolkata, which is 02:30 UTC');

  await ctx.sleep(3);
  await ctx.call('The next deploy', () => one.syncSchedules(queue, [daily, weekly]));
  await Promise.all([one.syncSchedules(queue, [daily, weekly]), two.syncSchedules(second, [daily, weekly])]);
  t.equal([(await keys()).length, (await nextRun('daily-report')).length], [2, 1], 'Two more deploys, two servers at once: still two schedulers, and one next job each', `There are ${(await keys()).length} schedulers now. Every deploy adds more reports per day.`);

  await one.syncSchedules(queue, [{ ...daily, pattern: '0 9 * * *' }, weekly]);
  const changed = await nextRun('daily-report');
  t.equal(changed.map((j) => new Date(j.timestamp + j.delay).getUTCHours()), [3], 'A changed time replaces the old one: 09:00, and no longer 08:00');

  await one.syncSchedules(queue, [weekly]);
  t.equal([await keys(), (await nextRun('daily-report')).length], [['weekly-cleanup'], 0], 'A schedule that is no longer in the list is removed, with its next job', 'The report is not in the code any more, but it still goes out every morning.');
  await ctx.call('An empty list', () => one.syncSchedules(queue, []));
  t.equal(await keys(), [], 'An empty list leaves nothing');
}
