export default async function check(ctx, t) {
  /** A fresh page, whose chart the check loads by hand. */
  const page = async () => {
    const { SalaryPage, network } = await ctx.load('SalaryPage', 'network');
    const { load } = network;
    const asked = [];
    network.load = () =>
      new Promise((resolve, reject) =>
        asked.push({
          arrive: async () => resolve(await load()),
          lose: () => reject(new Error('The connection was lost')),
        }),
      );
    return { view: await ctx.render(SalaryPage), asked };
  };
  const clock = ctx.clock();
  const { view, asked } = await page();
  await clock.tick(1000);
  t.equal(asked.length, 0, 'The page doesn’t load the chart', 'The chart was loaded before anybody asked for it.');
  await view.click('button');
  t.equal(asked.length, 1, 'The click loads it', view.el('figure') ? 'The chart was there without being loaded. Is there still an ordinary import of it?' : `network.load was called ${asked.length} times.`);
  if (asked.length !== 1) return;
  await clock.tick(150);
  t.equal([Boolean(view.el('.loading')), Boolean(view.el('figure'))], [false, false], 'After 150 ms there is no spinner yet');
  await clock.tick(100);
  t.equal(view.text('.loading'), 'Loading the chart…', 'After 250 ms there is');
  asked[0].arrive();
  await ctx.until(() => view.el('figure'));
  t.equal([view.text('figure'), Boolean(view.el('.loading'))], ['Salaries by city', false], 'Then the chart is shown');

  const second = await page();
  await second.view.click('button');
  second.asked[0]?.lose();
  await ctx.settle();
  t.equal(second.asked.length, 2, 'A failed load is tried again at once');
  second.asked[1]?.lose();
  await ctx.settle();
  t.equal([second.asked.length, Boolean(second.view.el('.failed'))], [3, false], 'And once more, with nothing said about it');
  second.asked[2]?.lose();
  await ctx.settle();
  t.equal([second.asked.length, second.view.text('.failed')], [3, 'The chart could not be loaded'], 'After the third failure it gives up and says so');
  ctx.errors();
}
