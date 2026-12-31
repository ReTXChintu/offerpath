export default async function check(ctx, t) {
  const { SavedJobs, SaveButton, HeaderBadge } = await ctx.load('SavedJobs', 'SaveButton', 'HeaderBadge');
  const store = ctx.inject(SavedJobs);
  t.ok(typeof store.ids === 'function' && typeof store.count === 'function', 'The service has the signals ids and count', 'SavedJobs needs two public signals, ids and count.');
  if (typeof store.ids !== 'function' || typeof store.count !== 'function') return;
  t.ok(store.ids.set === undefined, 'Nobody outside can set ids', 'ids has a set method: a component could change the list behind the service’s back.');
  const view = await ctx.host(
    '<app-header-badge /><app-save-button [jobId]="7" /><app-save-button [jobId]="9" />',
    { imports: [HeaderBadge, SaveButton] },
  );
  const page = () => [view.text('.badge'), ...view.texts('button')];
  t.equal(page(), ['0', 'Save', 'Save'], 'Nothing is saved at first');
  const before = store.ids();
  await view.click(view.all('button')[1]);
  t.equal(page(), ['1', 'Save', 'Saved'], 'Saving job 9 changes its button and the badge');
  t.equal([...store.ids()], [9], 'The service has the id');
  t.ok(store.ids() !== before, 'The service made a new array', 'The same array was changed in place: computed values and OnPush children won’t notice.');
  await view.click(view.all('button')[0]);
  await view.click(view.all('button')[1]);
  t.equal(page(), ['1', 'Saved', 'Save'], 'A second click takes job 9 out again');
}
