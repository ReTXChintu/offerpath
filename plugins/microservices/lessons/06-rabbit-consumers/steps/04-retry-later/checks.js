export default async function check(ctx, t) {
  const mod = await ctx.load(['startWorker']);
  if (!mod) return;
  const w = ctx.world();
  const tries = {};
  const sent = [];
  let start = ctx.clock.now();
  const sendEmail = async ({ to, failures = 0 }) => {
    (tries[to] ??= []).push(Math.round((ctx.clock.now() - start) / 1000));
    if (tries[to].length <= failures) throw new Error('421 try again later');
    sent.push(to);
  };
  const p = await w.process();
  if (!ctx.finished(t, await ctx.until(mod.startWorker({ channel: p.channel, sendEmail })), 'The worker starts')) return;
  start = ctx.clock.now();
  const put = (m) => p.channel.sendToQueue('emails', Buffer.from(JSON.stringify(m)), { persistent: true });
  put({ to: 'asha', failures: 2 });
  put({ to: 'ben' });
  await ctx.clock.advance(1000);
  t.equal(sent, ['ben'], "ben's email is sent right away: a failed message does not block the queue");
  const { idle } = await ctx.run({ maxTimers: 2000 });
  t.ok(idle, 'The worker comes to rest', 'A message is still going round. Count the retries, and stop after three.');
  t.equal(tries.asha, [0, 10, 20], "asha's email fails twice: it is tried after 0, 10 and 20 seconds, and then sent",
    `It was tried after ${ctx.show(tries.asha)} seconds.`);

  start = ctx.clock.now();
  const never = { to: 'chen', failures: 99 };
  put(never);
  const rest = await ctx.run({ maxTimers: 2000 });
  t.ok(rest.idle, 'A message that always fails comes to rest too', `It was tried ${tries.chen?.length} times and still goes round.`);
  t.equal(tries.chen, [0, 10, 20, 30], 'An email that always fails: one try and 3 retries, 10 seconds apart', `It was tried after ${ctx.show(tries.chen)} seconds.`);
  const count = (q) => w.rabbit.queue(q)?.ready;
  t.equal(count('emails.dead'), [never], 'Then it is in emails.dead, unchanged (and only it)');
  const left = w.rabbit.queue('emails');
  t.equal([left.ready.length, left.unacked.length, count('emails.retry')?.length], [0, 0, 0], 'Nothing is left in emails or emails.retry',
    count('emails.retry') === undefined ? 'There is no queue emails.retry.' : undefined);
}
