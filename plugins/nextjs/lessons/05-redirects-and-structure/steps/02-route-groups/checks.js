// A page inside a route group; a private folder.
export default async function check(ctx, t) {
  const r = await ctx.get('/exercises/12-groups/pricing');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, '/exercises/12-groups/pricing answers 200 (no group name in the URL)', `Got ${r.status}. The page file needs a default export.`);
  t.ok(/<h1[^>]*>Pricing<\/h1>/.test(r.html), 'It shows <h1>Pricing</h1>', 'Render an h1 with the text Pricing.');
  t.ok(r.html.includes('Marketing area'), 'The (marketing) layout wraps it (the banner)', 'Keep the page inside the (marketing) folder, so its layout applies.');
  const cards = r.html.match(/data-testid="price-card"/g) ?? [];
  t.equal(cards.length, 2, 'It shows two PriceCards', `Expected 2 PriceCards, got ${cards.length}. Import PriceCard from the _components folder.`);
  t.ok(/Free<\/strong>: \$0/.test(r.html) && /Pro<\/strong>: \$12/.test(r.html), 'The plans are Free ($0) and Pro ($12)', 'Pass plan and price to each card: Free with 0, Pro with 12.');
  const priv = await ctx.get('/exercises/12-groups/_components');
  t.ok(priv.status === 404, '_components is a private folder (404)', `Got ${priv.status}.`);
}
