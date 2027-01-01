export default async function check(ctx, t) {
  const { JobFilter } = await ctx.load('JobFilter');
  const view = await ctx.render(JobFilter);
  const choose = async (index) => {
    const select = view.el('select');
    select.selectedIndex = index;
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
    await ctx.settle();
  };
  t.equal(view.text('p'), 'Jobs in Pune, 0+ years', 'It starts with Pune');
  await view.type('input', 'Mumbai');
  t.equal(view.text('p'), 'Jobs in Mumbai, 0+ years', 'Typing a city changes the sentence');
  await choose(1);
  t.equal(view.text('p'), 'Jobs in Mumbai, 3+ years', 'So does choosing the years');
  await view.click('button');
  t.equal([view.value('input'), view.el('select').selectedIndex, view.text('p')], ['Pune', 0, 'Jobs in Pune, 0+ years'], 'Reset brings back Pune and 0, in the fields and in the sentence');
  await view.type('input', 'Delhi');
  await choose(2);
  t.equal(view.text('p'), 'Jobs in Delhi, 5+ years', 'And after a reset the fields still work');
  await view.click('button');
  t.equal(view.text('p'), 'Jobs in Pune, 0+ years', 'A second reset works too');
}
