export default async function check(ctx, t) {
  const mod = await ctx.load(['updateJson']);
  if (!mod) return;
  const s = await ctx.storage();
  await s.put('state', 'votes.json', JSON.stringify({ title: 'Lunch' }));
  const blob = (name) => s.blobs.getContainerClient('state').getBlockBlobClient(name);
  const vote = (name, who) => mod.updateJson(blob(name), (v) => ({ ...v, [who]: true }));

  const one = await ctx.watch(() => vote('votes.json', 'asha'));
  if (!ctx.finished(t, one, 'One change is saved')) return;
  t.equal([await s.json('state', 'votes.json'), one.value], [{ title: 'Lunch', asha: true }, { title: 'Lunch', asha: true }], 'One change is saved, and returned');

  // Somebody writes at the worst moment: after the read, while the change is worked out.
  let calls = 0;
  const race = await ctx.attempt(() =>
    mod.updateJson(blob('votes.json'), (v) => {
      calls++;
      if (calls === 1) ctx.syncPut(blob('votes.json').url, s, { ...v, bilal: true });
      return { ...v, chen: true };
    }));
  if (!ctx.finished(t, race, 'A change that somebody else made in between survives')) return;
  t.equal(await s.json('state', 'votes.json'), { title: 'Lunch', asha: true, bilal: true, chen: true }, 'A change that somebody else made in between survives',
    'Bilal voted between your read and your write, and Bilal’s vote is gone. Write only if the blob is still the one you read.');

  const voters = ['dev', 'esha', 'farid', 'gita', 'hana'];
  const many = await ctx.attempt(() => Promise.all(voters.map((v) => vote('votes.json', v))));
  if (ctx.finished(t, many, 'Five writers at once: nothing is lost'))
    t.equal(Object.keys(await s.json('state', 'votes.json')).length, 9, 'Five writers at once: nothing is lost');

  const fresh = await ctx.attempt(() => Promise.all(['a', 'b', 'c'].map((v) => vote('new.json', v))));
  if (ctx.finished(t, fresh, 'A blob that doesn’t exist starts as {}, also with three writers at once'))
    t.equal(Object.keys((await s.json('state', 'new.json')) ?? {}).sort(), ['a', 'b', 'c'], 'A blob that doesn’t exist starts as {}, also with three writers at once');

  const mine = new Error('no more votes');
  const before = await s.text('state', 'votes.json');
  const thrown = await ctx.watch(() => mod.updateJson(blob('votes.json'), () => { throw mine; }));
  t.ok(thrown.error === mine && before === (await s.text('state', 'votes.json')), 'An error from change() passes through, and nothing is written', thrown.error ? `It rejected with: ${ctx.describe(thrown.error)}` : 'It resolved.');
}
