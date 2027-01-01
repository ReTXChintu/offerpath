export default async function check(ctx, t) {
  const { SaveButton, HeaderBadge, useSavedJobs } = await ctx.load('SaveButton', 'HeaderBadge', 'useSavedJobs');
  const pinia = ctx.pinia();
  const store = useSavedJobs();
  t.equal([store.ids?.length, store.count], [0, 0], 'At first nothing is saved');
  t.ok(typeof store.toggle === 'function' && typeof store.isSaved === 'function', 'The store has toggle and isSaved', 'Return them from the store’s setup function.');
  if (typeof store.toggle !== 'function' || typeof store.isSaved !== 'function') return;
  const view = await ctx.host(
    '<HeaderBadge /><SaveButton :job-id="7" /><SaveButton :job-id="8" />',
    { components: { SaveButton, HeaderBadge }, plugins: [pinia] },
  );
  t.equal([view.text('.badge'), ...view.texts('button')], ['0', 'Save', 'Save'], 'The page says so');
  await view.click(view.all('button')[0]);
  t.equal([view.text('.badge'), ...view.texts('button')], ['1', 'Saved', 'Save'], 'A click saves this job, and the header counts it');
  t.equal([[...store.ids], store.count, store.isSaved(7), store.isSaved(8)], [[7], 1, true, false], 'The store knows it');
  store.toggle(8);
  await ctx.settle();
  t.equal([view.text('.badge'), ...view.texts('button')], ['2', 'Saved', 'Saved'], 'A change in the store shows on the page');
  await view.click(view.all('button')[0]);
  t.equal([[...store.ids], view.text('.badge')], [[8], '1'], 'A second click takes the job out again');
}
