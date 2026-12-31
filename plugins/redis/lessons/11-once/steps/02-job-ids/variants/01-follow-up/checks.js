export default async function check(ctx, t) {
  const one = await ctx.load(['planFollowUp']);
  const two = await ctx.another(['planFollowUp']);
  const { Worker } = await import('bullmq');
  const queue = await ctx.queue('support');
  const planned = async (ticketId) => (await queue.getJobs(['delayed', 'waiting'])).filter((j) => j.data.ticketId === ticketId);
  const hoursLeft = (job) => job && Math.round((job.timestamp + job.delay - Date.now()) / 360_000) / 10;

  await ctx.call('planFollowUp runs', () => one.planFollowUp(queue, 7, 24));
  let jobs = await planned(7);
  t.equal([jobs.length, jobs[0]?.name, hoursLeft(jobs[0])], [1, 'follow-up', 24], 'A follow-up is planned in 24 hours');
  await ctx.call('The customer writes again', () => two.planFollowUp(queue, 7, 48));
  jobs = await planned(7);
  t.equal([jobs.length, hoursLeft(jobs[0])], [1, 48], 'The customer writes again: still one, now in 48 hours', `There are ${jobs.length} planned, the first in ${hoursLeft(jobs[0])} hours.`);
  await one.planFollowUp(queue, 7, 2);
  await one.planFollowUp(queue, 8, 5);
  jobs = await planned(7);
  t.equal([jobs.length, hoursLeft(jobs[0]), (await planned(8)).length], [1, 2, 1], 'It can also move to an earlier time, and other tickets have their own');

  const sent = [];
  const worker = new Worker('support', async (job) => void sent.push(job.data.ticketId), { connection: ctx.connection });
  worker.on('error', () => undefined);
  await jobs[0].promote();
  await ctx.until(async () => sent.length > 0 && (await queue.getActiveCount()) === 0, 3000);
  t.equal(sent, [7], 'When the time has come it is sent once');
  await one.planFollowUp(queue, 7, 24);
  t.equal((await planned(7)).length, 1, 'After that a new one can be planned');
  await worker.close();
}
