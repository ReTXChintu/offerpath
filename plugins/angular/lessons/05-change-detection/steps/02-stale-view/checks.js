export default async function check(ctx, t) {
  const { PriceTicker, PriceFeed } = await ctx.load('PriceTicker', 'PriceFeed');
  const view = await ctx.render(PriceTicker);
  t.equal(view.text('p'), 'Price: 100', 'It starts at 100');
  ctx.inject(PriceFeed).arrive(104);
  await ctx.settle();
  t.equal(view.text('p'), 'Price: 104', 'A price from outside reaches the page', `The feed said 104, and the page still says "${view.text('p')}".`);
  ctx.inject(PriceFeed).arrive(99);
  await ctx.settle();
  t.equal(view.text('p'), 'Price: 99', 'So does the next one');
}
