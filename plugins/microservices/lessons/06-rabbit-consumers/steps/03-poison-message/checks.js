export default async function check(ctx, t) {
  const mod = await ctx.load(['startWorker']);
  if (!mod) return;
  const w = ctx.world();
  const sent = [];
  const sendEmail = async (email) => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (email.to === 'nobody@nowhere') throw new Error('550 no such user');
    sent.push(email.to);
  };
  const p = await w.process();
  if (!ctx.finished(t, await ctx.until(mod.startWorker({ channel: p.channel, sendEmail })), 'The worker starts')) return;
  const put = (text) => p.channel.sendToQueue('emails', Buffer.from(text));
  const good = (to) => put(JSON.stringify({ to, subject: 'Hello' }));
  good('asha');
  put('{ broken');
  put('{"subject":"No address"}');
  good('nobody@nowhere');
  good('ben');
  const { idle } = await ctx.run({ maxTimers: 1000 });
  const main = w.rabbit.queue('emails');
  t.ok(idle, 'The worker comes to rest: no message goes round and round',
    `${main.delivered} deliveries for 5 messages, and it is still going. A rejected message goes back into the queue unless you say otherwise.`);
  t.equal(sent, ['asha', 'ben'], 'The good emails are sent, also the one behind the bad messages',
    w.rabbit.crashes.length ? `The worker crashed: ${ctx.describe(w.rabbit.crashes[0])}. An error must not leave the handler.` : sent.includes(undefined) ? 'It tried to send an email without an address.' : undefined);
  const dead = w.rabbit.queue('emails.dead');
  if (!dead) {
    t.fail('The bad messages are in emails.dead', 'There is no queue emails.dead.');
    return;
  }
  t.equal(dead.ready, ['{ broken', { subject: 'No address' }, { to: 'nobody@nowhere', subject: 'Hello' }], 'The three bad messages are in emails.dead, unchanged');
  t.equal(main.delivered, 5, 'Every message was delivered once');
  t.equal(dead.messages.map((m) => m.properties.headers['x-death']?.[0]?.reason), ['rejected', 'rejected', 'rejected'], 'The broker moved them itself (x-death says "rejected")',
    'They have no x-death header. Let the queue dead-letter them instead of publishing them yourself.');
}
