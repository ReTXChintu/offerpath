export default async function check(ctx, t) {
  const { JobSearch, stats } = await ctx.load('JobSearch', 'stats');
  const view = await ctx.render(JobSearch);
  const during = async (fn) => {
    stats.calls = 0;
    await fn();
    return stats.calls;
  };
  const typed = await during(() => view.type('.query', 'developer'));
  t.equal(view.texts('li'), ['Vue Developer', 'React Developer'], 'The query filters the list');
  t.equal(typed, 1, 'A new query filters once', `One new query filtered the list ${typed} times.`);
  const noted = await during(() => view.type('.note', 'call them'));
  t.equal(view.text('p'), '2 jobs. call them', 'The note is shown');
  t.equal(noted, 0, 'Typing a note doesn’t filter at all', `Typing a note filtered the list ${noted} times.`);
  await view.click('button');
  t.equal(view.text('p'), '3 jobs. call them', 'A job pushed into the list is found too');
}
