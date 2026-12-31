export default async function check(ctx, t) {
  const s = await ctx.storage();
  const host = ctx.functions(s);
  if (!(await ctx.load([]))) return;
  const fn = host.functions.get('count-words');
  if (!t.ok(fn && /queueTrigger/i.test(fn.trigger.type) && fn.trigger.queueName === 'uploads', 'count-words is triggered by the queue uploads', `Registered: ${[...host.functions.keys()].join(', ') || 'nothing'}.`)) return;
  const queue = await s.queue('uploads');
  await s.put('uploads', 'f-1.txt', 'three little words');
  await s.put('uploads', 'f-2.txt', '  one\n\ttwo   three\r\nfour ');
  await s.put('uploads', 'f-3.txt', '');
  for (const id of ['f-1', 'f-2', 'f-3']) await queue.sendMessage(JSON.stringify({ id }));
  await host.queueTick();
  const failed = host.invocations.find((i) => i.error);
  if (failed) t.fail('The handler runs without an error', ctx.describe(failed.error));
  const results = {};
  for (const id of ['f-1', 'f-2', 'f-3']) results[id] = await s.json('results', `${id}.json`);
  t.equal(results['f-1'], { id: 'f-1', words: 3 }, 'uploads/f-1.txt gives results/f-1.json with 3 words', results['f-1'] === undefined ? 'There is no blob results/f-1.json. Does the function have an output binding, and does it return the result?' : undefined);
  t.equal([results['f-2']?.words, results['f-3']?.words], [4, 0], 'Any white space separates words, and an empty file has none');
  t.equal(await s.count('uploads'), 0, 'The messages are done');

  await queue.sendMessage(JSON.stringify({ id: 'late' }));
  await host.queueTick();
  t.equal([await s.count('uploads'), await s.names('results')], [1, ['f-1.json', 'f-2.json', 'f-3.json']], 'Without the blob, the message stays in the queue and there is no result',
    'The host thinks the message is done, so the file will never be counted. How does the host learn that something went wrong?');
  await s.put('uploads', 'late.txt', 'here I am');
  await host.queueTick();
  t.equal(await s.json('results', 'late.json'), { id: 'late', words: 3 }, 'When the blob is there at the second try, the result is written');
  await queue.sendMessage(JSON.stringify({ id: 'never' }));
  await host.drain();
  t.equal(await s.count('uploads-poison'), 1, 'After 5 tries the host moves the message to uploads-poison');
}
