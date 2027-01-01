export default async function check(ctx, t) {
  const { JobFinder, SearchField } = await ctx.load('JobFinder', 'SearchField');
  const clock = ctx.clock();
  const view = await ctx.render(JobFinder);
  t.equal(view.texts('li'), ['VUE DEVELOPER', 'REACT DEVELOPER', 'TECH LEAD'], 'The titles are in capital letters');
  await view.type('input', 'developer');
  t.equal(view.texts('li').length, 2, 'Typing filters the jobs', `"developer" is typed, and the page shows ${view.texts('li').length} jobs.`);
  await view.type('input', 'react');
  t.equal([view.value('input'), view.texts('li')], ['react', ['REACT DEVELOPER']], 'The field and the list go together');
  await clock.tick(3000);
  t.equal(view.text('.open'), '3 s', 'The seconds are counted');
  const field = await ctx.host('<SearchField v-model="text" /><b>{{ text }}</b>', { components: { SearchField }, state: { text: 'vue' } });
  t.equal(field.value('input'), 'vue', 'The field shows what its parent gives it');
  await field.type('input', 'go');
  t.equal(field.text('b'), 'go', 'And v-model works for any parent');
  await view.unmount();
  t.equal(clock.waiting(), 0, 'After the page is closed no timer is left', 'The clock still runs: was the clean-up called at all?');
  const warned = ctx.warnings();
  t.ok(!warned.length, 'Vue has nothing to warn about', warned[0]);
}
