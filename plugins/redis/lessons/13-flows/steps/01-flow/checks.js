export default async function check(ctx, t) {
  const { startExport, buildMonth, combine } = await ctx.load(['startExport', 'buildMonth', 'combine']);
  const { FlowProducer, Worker } = await import('bullmq');
  const { connection } = ctx;
  const flows = new FlowProducer({ connection });
  const exportsQueue = await ctx.queue('exports');
  const monthsQueue = await ctx.queue('export-months');
  const orders = { '2026-01': 30, '2026-02': 12, '2026-03': 25, '2026-10': 8 };
  const state = async (id, wanted, ms = 4000) => {
    await ctx.until(async () => wanted.includes(await exportsQueue.getJobState(id)), ms);
    return exportsQueue.getJobState(id);
  };

  const id = await ctx.call('startExport runs', () => startExport(flows, 'x1', ['2026-10', '2026-02', '2026-01', '2026-03']));
  const parent = id && (await exportsQueue.getJob(id));
  if (!t.ok(parent, 'It returns the id of the parent job in the queue exports', `There is no job ${ctx.show(id)} in exports.`)) return;
  t.equal([parent.name, parent.data], ['combine', { exportId: 'x1' }], 'The parent is `combine`, with the export’s id');
  const children = await monthsQueue.getJobs(['waiting']);
  t.equal(children.map((c) => `${c.name} ${c.data.exportId} ${c.data.month}`).sort(), ['month x1 2026-01', 'month x1 2026-02', 'month x1 2026-03', 'month x1 2026-10'], 'There is one child per month in export-months');
  t.equal(await parent.getState(), 'waiting-children', 'The parent waits for its children');

  const events = [];
  const parts = new Worker('export-months', (job) => buildMonth(job, async (month) => {
    // The last month in the list is ready first.
    await ctx.sleep(month === '2026-10' ? 90 : 20);
    if (!(month in orders)) throw new Error(`no data for ${month}`);
    events.push(month);
    return orders[month];
  }), { connection, concurrency: 4 });
  const whole = new Worker('exports', (job) => (events.push(job.data.exportId), combine(job)), { connection });
  for (const w of [parts, whole]) w.on('error', () => undefined);

  await state(id, ['completed', 'failed']);
  t.equal([events.length, events.at(-1)], [5, 'x1'], '`combine` starts when the last month is done');
  const done = await exportsQueue.getJob(id);
  t.equal(done.returnvalue, { months: [{ month: '2026-01', orders: 30 }, { month: '2026-02', orders: 12 }, { month: '2026-03', orders: 25 }, { month: '2026-10', orders: 8 }], total: 75 }, 'The months in order, and 75 orders in total',
    done.failedReason ? `The job failed: ${done.failedReason}` : undefined);

  const bad = await startExport(flows, 'x2', ['2026-01', '1999-01']);
  t.equal(await state(bad, ['failed', 'completed'], 2500), 'failed', 'One month fails for good: the export fails too', 'The parent is still waiting for its child, and it will wait for ever. Nobody gets an error.');
}
