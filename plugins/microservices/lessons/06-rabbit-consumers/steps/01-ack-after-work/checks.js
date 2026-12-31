export default async function check(ctx, t) {
  const mod = await ctx.load(['startWorker']);
  if (!mod) return;
  const w = ctx.world();
  const sent = [];
  const sendEmail = async ({ to }) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    sent.push(to);
  };
  const a = await w.process();
  if (!ctx.finished(t, await ctx.until(mod.startWorker({ channel: a.channel, sendEmail })), 'The worker starts')) return;
  const from = await w.process();
  const put = (to) => from.channel.sendToQueue('emails', Buffer.from(JSON.stringify({ to, subject: 'Your order' })), { persistent: true });
  put('asha');
  await ctx.clock.advance(500);
  const during = w.rabbit.queue('emails');
  t.equal(during.unacked.map((m) => m.to), ['asha'], 'While the email is being sent, the broker still has the message',
    'The broker has already forgotten the message, although the work is not done. If the worker dies now, the email is lost.');
  await ctx.run();
  const done = w.rabbit.queue('emails');
  t.equal([sent, done.ready.length, done.unacked.length], [['asha'], 0, 0], 'After the work it is acknowledged and gone');

  put('ben');
  await ctx.clock.advance(1);
  a.kill();
  sent.length = 0;
  const b = await w.process();
  // Only the new worker's emails count: the old server is off.
  const sentByB = [];
  await ctx.until(mod.startWorker({ channel: b.channel, sendEmail: async (m) => (await sendEmail(m), sentByB.push(m.to)) }));
  await ctx.run();
  t.equal(sentByB, ['ben'], 'The worker dies in the middle of an email: the next worker sends it', 'The email to ben is lost: no worker ever got the message again.');
  for (const name of ['chen', 'dina']) put(name);
  await ctx.run();
  t.equal(sentByB, ['ben', 'chen', 'dina'], 'The worker goes on with the next messages', w.rabbit.crashes.length ? `The worker crashed: ${ctx.describe(w.rabbit.crashes[0])}` : undefined);
}
