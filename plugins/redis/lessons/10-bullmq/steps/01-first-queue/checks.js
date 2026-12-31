export default async function check(ctx, t) {
  const { enqueueWelcome, startMailWorker } = await ctx.load(['enqueueWelcome', 'startMailWorker']);
  const queue = await ctx.queue('mails');
  const asha = { id: 7, email: 'old@example.com', name: 'Asha', passwordHash: 'x9$secret' };
  const users = new Map([[7, asha]]);
  const sent = [];
  let broken = false;

  const id = await ctx.call('enqueueWelcome runs', () => enqueueWelcome(queue, asha));
  const waiting = id && (await queue.getJob(id));
  if (!t.ok(waiting, 'It returns the id of the new job', `There is no job with the id ${ctx.show(id)}.`)) return;
  t.equal([waiting.name, waiting.data], ['welcome', { userId: 7 }], 'The job is named welcome, and carries only the user’s id');
  t.equal(await waiting.getState(), 'waiting', 'Nobody has done it yet: it is waiting');

  // The user changes the address before the worker comes to it.
  users.set(7, { ...asha, email: 'asha@example.com' });
  const worker = await ctx.call('startMailWorker runs', () => startMailWorker(ctx.connection, {
    findUser: async (userId) => users.get(userId),
    sendMail: async (mail) => {
      await ctx.sleep(40);
      if (broken) throw new Error('mail server is down');
      sent.push(mail);
      return { messageId: `m-${sent.length}`, raw: '250 OK' };
    },
  }));
  if (!t.ok(typeof worker?.close === 'function', 'It returns the worker', `It returned ${ctx.show(worker)}.`)) return;

  const state = (jobId, wanted) => ctx.until(async () => wanted.includes(await queue.getJobState(jobId)), 4000);
  t.ok(await state(id, ['completed']), 'The worker completes the job', `The job is ${await queue.getJobState(id)}: ${(await queue.getJob(id))?.failedReason ?? 'nobody took it from the queue mails'}.`);
  t.equal(sent, [{ to: 'asha@example.com', name: 'Asha' }], 'One mail, to the address the user has now', `Sent: ${ctx.show(sent)}. Is the user loaded when the job runs, and does the job wait for the mail?`);
  t.equal((await queue.getJob(id))?.returnvalue, { messageId: 'm-1' }, 'The job’s result is the message id');

  broken = true;
  const bad = await enqueueWelcome(queue, asha);
  await state(bad, ['failed', 'completed', 'delayed']);
  t.ok((await queue.getJobState(bad)) !== 'completed', 'When the mail can’t be sent, the job is not completed', 'The job says "completed", but there was no mail.');
  broken = false;

  await worker.close();
  await queue.obliterate({ force: true });
  const fast = await startMailWorker(ctx.connection, { findUser: async () => asha, sendMail: async () => ({ messageId: 'x' }) });
  let last;
  for (let i = 0; i < 80; i++) last = await enqueueWelcome(queue, asha);
  await state(last, ['completed']);
  await ctx.until(async () => (await queue.getJobCounts('waiting', 'active')).waiting === 0, 2000);
  t.equal(await queue.getCompletedCount(), 50, 'After 80 jobs, the 50 newest are kept', `${await queue.getCompletedCount()} completed jobs are kept in memory.`);
  await fast.close();
}
