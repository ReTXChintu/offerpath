export default async function check(ctx, t) {
  const mod = await ctx.load(['runLongJob']);
  if (!mod) return;
  const s = await ctx.storage();
  const queue = await s.queue('videos');
  const take = async () => (await queue.receiveMessages({ visibilityTimeout: 2 })).receivedMessageItems;

  await queue.sendMessage('trip.mp4');
  const [message] = await take();
  let rival = 0;
  let got;
  const long = await ctx.watch(() =>
    mod.runLongJob(queue, message, async (text) => {
      got = text;
      // 3.6 seconds of work with a timeout of 2; another worker keeps asking.
      for (let i = 0; i < 9; i++) {
        await ctx.sleep(400);
        rival += (await queue.peekMessages()).peekedMessageItems.length;
      }
    }, 2));
  t.equal(got, 'trip.mp4', 'The work gets the text of the message');
  t.ok(rival === 0, 'While the work runs, no other worker can see the message', 'The message became visible while the job was still running: a second worker would now do the same job.');
  if (long.error?.statusCode === 404 || long.error?.statusCode === 400)
    t.fail('After the work, the message is deleted', `${ctx.describe(long.error)} The pop receipt was too old: each renewal gives you a new one.`);
  else if (ctx.finished(t, long, 'After the work, the message is deleted'))
    t.equal(await s.count('videos'), 0, 'After the work, the message is deleted');

  await queue.clearMessages();
  await queue.sendMessage('broken.mp4');
  const [second] = await take();
  const mine = new Error('codec not supported');
  const failed = await ctx.watch(() => mod.runLongJob(queue, second, async () => { await ctx.sleep(1200); throw mine; }, 2));
  t.ok(failed.error === mine, 'When the work fails, it rejects with that error', failed.error ? ctx.describe(failed.error) : 'It resolved.');
  t.equal(await s.count('videos'), 1, 'The message is not deleted then');
  const after = await ctx.watch(() => ctx.sleep(2300));
  t.ok(!after.requests.some((r) => r.method === 'PUT'), 'And the renewing stops', 'A timer still renews the message, so nobody will ever get it again.');
  t.equal((await queue.peekMessages()).peekedMessageItems.length, 1, 'So the message comes back for the next try');
}
