export default async function check(ctx, t) {
  const loaded = () => ctx.logs().some((l) => l.includes('salary-chart.ts was loaded'));
  const { JobPage } = await ctx.load('JobPage');
  const view = await ctx.render(JobPage);
  await ctx.sleep(30);
  await ctx.settle();
  t.ok(!loaded(), 'The chart’s file is not loaded with the page', 'salary-chart.ts was loaded before anybody pressed the button.');
  t.equal(view.text('p.hint'), 'Salaries are not loaded yet', 'The hint is shown until then');
  t.ok(!view.el('figure'), 'There is no chart yet', 'The chart is on the page already.');
  await view.click('button');
  for (let i = 0; i < 40 && !view.el('figure'); i++) await ctx.sleep(10);
  await ctx.settle();
  t.equal(view.text('figure'), 'Salaries by city', 'A click shows the chart', 'The chart did not appear after a click on the button.');
  t.ok(loaded(), 'Its file was loaded by the click');
  t.ok(!view.el('p.hint'), 'The hint is gone');
}
