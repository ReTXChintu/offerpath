export default async function check(ctx, t) {
  const cloud = await ctx.cloud();
  const s = cloud.storage;
  await s.container('uploads');
  await s.queue('jobs');
  await s.newTable('results');
  const app = cloud.identity('id-files-dev', { user: true });
  const { container, table } = cloud.scope;
  cloud.assign(app, 'Storage Blob Data Reader', container('uploads'));
  cloud.assign(app, 'Storage Table Data Contributor', table('results'));
  cloud.runAs(app);
  Object.assign(process.env, { AZURE_CLIENT_ID: app.clientId, FILES_BLOB_URL: `${cloud.url.blob}/`, FILES_QUEUE_URL: `${cloud.url.queue}/`, FILES_TABLE_URL: `${cloud.url.table}/` });
  const host = ctx.functions(s);
  if (!(await ctx.load([]))) return;
  const row = async (key) => {
    const r = (await s.rows('results')).find((x) => x.partitionKey === 'files' && x.rowKey === key);
    if (!r) return undefined;
    const { name, words, files } = r;
    return Object.fromEntries(Object.entries({ name, files, words }).filter(([, v]) => v !== undefined));
  };
  const errorOf = () => host.invocations.findLast((i) => i.error)?.error;

  await s.put('uploads', 'aaa.txt', 'one two  three\nfour');
  await s.send('jobs', { id: 'aaa', name: 'a.txt' });
  await host.queueTick();
  if (!t.equal(await row('aaa'), { name: 'a.txt', words: 4 }, 'A file gives a result row with its name and words', errorOf() && `The handler threw: ${ctx.describe(errorOf())}`)) return;
  t.equal(await row('totals'), { files: 1, words: 4 }, 'The first file makes the totals row');
  t.equal(await s.count('jobs'), 0, 'The message is done');

  await s.send('jobs', { id: 'aaa', name: 'a.txt' });
  await host.queueTick();
  t.equal([await row('totals'), await s.count('jobs')], [{ files: 1, words: 4 }, 0], 'The same message later changes nothing, and is done too', `The totals are ${ctx.show(await row('totals'))}, and ${await s.count('jobs')} messages are left.`);

  // Eight files at once, each delivered twice at the same moment.
  for (let i = 1; i <= 8; i++) {
    await s.put('uploads', `f${i}.txt`, 'word '.repeat(i));
    await Promise.all([1, 2].map(() => s.send('jobs', { id: `f${i}`, name: `${i}.txt` })));
  }
  await host.queueTick();
  const failed = host.invocations.filter((i) => i.error).length;
  t.equal(failed, 0, 'Sixteen messages at once: none of them fails', failed ? `${failed} ended with an error, the last with: ${ctx.describe(errorOf())}` : undefined);
  await host.drain();
  t.equal(await row('totals'), { files: 9, words: 40 }, 'Eight files, each delivered twice at the same moment, are counted once', `Expected 9 files and 40 words, got ${ctx.show(await row('totals'))}.`);
  t.equal((await s.rows('results')).length, 10, 'There are nine results and the totals');
  const writes = cloud.requests.filter((r) => r.service === 'table' && !['GET', 'HEAD'].includes(r.method));
  t.ok(writes.every((r) => r.path.endsWith('$batch')), 'The result and the totals are written in one transaction', 'They are written one after the other. If the process dies in between, the totals are wrong for ever, because the next delivery finds the result and stops.');

  await s.send('jobs', { id: 'gone', name: 'gone.txt' });
  await host.drain();
  t.equal([await s.count('jobs-poison'), await row('gone')], [1, undefined], 'A message without a file fails, and ends in the poison queue after 5 tries', 'The function ended without an error, so the host deleted the message and nobody will notice.');
}
