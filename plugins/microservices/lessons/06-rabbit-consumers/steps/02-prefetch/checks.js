export default async function check(ctx, t) {
  const mod = await ctx.load(['startWorker']);
  if (!mod) return;
  const w = ctx.world();
  const from = await w.process();
  await from.channel.assertQueue('images', { durable: true });
  const put = (n) => from.channel.sendToQueue('images', Buffer.from(JSON.stringify({ image: n })));
  const worker = async (seconds, concurrency) => {
    const p = await w.process();
    const stats = { done: 0, now: 0, most: 0 };
    const render = async () => {
      stats.most = Math.max(stats.most, ++stats.now);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      stats.now -= 1;
      stats.done += 1;
    };
    const r = await ctx.until(mod.startWorker({ channel: p.channel, render }, { concurrency }));
    return { ...p, stats, started: r };
  };
  const slow = await worker(9, 2);
  if (!ctx.finished(t, slow.started, 'The worker starts')) return;
  const fast = await worker(1, 2);
  for (let i = 1; i <= 20; i++) put(i);
  await ctx.clock.advance(100);
  t.equal([slow.stats.most, fast.stats.most], [2, 2], 'With concurrency 2, each worker renders 2 images at a time',
    `The slow server started ${slow.stats.most} images at once. Tell the broker how many unacked messages it may give you.`);
  t.equal(w.rabbit.queue('images').ready.length, 16, 'The other 16 images wait in the queue, for whoever is free next');
  await ctx.run();
  t.equal(slow.stats.done + fast.stats.done, 20, 'All 20 images are rendered');
  t.ok(fast.stats.done >= 16, `The fast server does most of the work (${fast.stats.done} of 20)`, `The fast server rendered ${fast.stats.done} and the slow one ${slow.stats.done}.`);
  const single = await worker(1, 1);
  slow.kill();
  fast.kill();
  for (let i = 0; i < 4; i++) put(i);
  await ctx.run();
  t.equal([single.stats.most, single.stats.done], [1, 4], 'With concurrency 1 a worker takes one at a time');
}
