/** Makes every message in the queue visible again at once, as if the timeout had passed. */
async function comeBack(queue, held) {
  for (const m of held) await queue.updateMessage(m.messageId, m.popReceipt, undefined, 0);
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['processBatch']);
  if (!mod) return;
  const s = await ctx.storage();
  const queue = await s.queue('jobs');
  const poison = await s.queue('jobs-poison');
  const send = (job) => queue.sendMessage(typeof job === 'string' ? job : JSON.stringify(job));

  for (let i = 1; i <= 20; i++) await send({ id: i });
  const seen = [];
  const first = await ctx.watch(() => mod.processBatch(queue, poison, async (job) => void seen.push(job.id)));
  if (!ctx.finished(t, first, 'It handles a batch')) return;
  t.equal([first.value, seen.length], [{ done: 16, failed: 0, poisoned: 0 }, 16], 'It takes 16 messages and handles each of them');
  t.equal(await s.count('jobs'), 4, 'What is done is deleted, the other 4 stay');
  const take = first.requests.find((r) => r.method === 'GET' && /messages$/.test(r.path));
  t.equal(take?.query.visibilitytimeout, '60', 'It hides the messages for 60 seconds', `The request said ${ctx.show(take?.query.visibilitytimeout ?? 'nothing, so 30')}.`);

  await queue.clearMessages();
  await send({ id: 'a' });
  await send({ id: 'bad' });
  await send('not json {');
  await send({ id: 'c' });
  const during = [];
  const second = await ctx.watch(() =>
    mod.processBatch(queue, poison, async (job) => {
      during.push(await s.count('jobs'));
      if (job.id === 'bad') throw new Error('no such file');
    }));
  if (!ctx.finished(t, second, 'A job that fails doesn’t stop the others')) return;
  t.equal(second.value, { done: 2, failed: 2, poisoned: 0 }, 'Two are done and two failed: a failing job and one that is not JSON');
  t.ok(during[0] === 4, 'A message is deleted only after its work is done', 'While the first job was running, its message was already gone. A crash at that moment would lose the job.');
  t.equal([await s.count('jobs'), await s.count('jobs-poison')], [2, 0], 'The two that failed are still in the queue');

  // One message, delivered again and again. Four deliveries by the checks, the fifth by you.
  await queue.clearMessages();
  await send({ id: 'poison' });
  for (let i = 0; i < 4; i++) await comeBack(queue, (await queue.receiveMessages({ visibilityTimeout: 30 })).receivedMessageItems);
  const fifth = await ctx.watch(() => mod.processBatch(queue, poison, async () => { throw new Error('never works'); }));
  if (!ctx.finished(t, fifth, 'The 5th failure moves the message away')) return;
  t.equal([fifth.value, await s.count('jobs'), await s.count('jobs-poison')], [{ done: 0, failed: 0, poisoned: 1 }, 0, 1], 'The 5th failure moves the message to the poison queue');
  const moved = (await poison.peekMessages()).peekedMessageItems[0]?.messageText;
  t.equal(moved, '{"id":"poison"}', 'With its text unchanged, so that somebody can look at it');
  const calls = fifth.requests.filter((r) => /messages/.test(r.path) && r.method !== 'GET').map((r) => r.method);
  t.equal(calls, ['POST', 'DELETE'], 'First into the poison queue, then out of the first one', 'Deleting first loses the message if the process dies in between. The other way round, it is at worst in both queues.');
}
