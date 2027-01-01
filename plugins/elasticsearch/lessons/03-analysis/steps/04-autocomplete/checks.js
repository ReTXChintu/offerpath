export default async function check(ctx, t) {
  const { createSuggest, suggest } = await ctx.load(['createSuggest', 'suggest']);
  await ctx.call('createSuggest runs', () => createSuggest(ctx.client));
  await ctx.call('Names can be saved', () => ctx.fill('suggest', ctx.data.products.map(({ sku, name }) => ({ sku, name })), 'sku'));
  const type = (s) => ctx.call(`Typing "${s}"`, () => suggest(ctx.client, s));
  const names = (re) => ctx.data.products.map((p) => p.name).filter((n) => re.test(n)).sort();

  const mo = await type('mo');
  if (!t.ok(Array.isArray(mo) && mo.every((x) => typeof x === 'string') && mo.length, 'suggest returns names', `suggest('mo') returned ${ctx.show(mo)}. It should be an array of strings.`)) return;
  t.ok(mo.length === 5 && mo.every((n) => /\bmo/i.test(n)), '"mo" finds five names: mice and monitors', `It returned ${mo.length}: ${mo.join(' · ')}`);
  t.equal((await type('mouse')).sort(), names(/\bmouse/i), '"mouse" finds mice and no monitors', 'The whole word also finds other words that begin with "mo". The search text was cut into beginnings as well.');
  t.equal(await type('wire keyb'), ['Wireless keyboard', 'Compact wireless keyboard for tablets'], '"wire keyb": both words must fit');
  t.equal(await type('NOISE canc'), ['Noise cancelling headphones'], 'Upper case makes no difference');
  t.equal((await type('mechanical')).sort(), names(/mechanical/i), 'A long word typed to the end is still found');
  t.equal(await type('board'), [], '"board" finds nothing: it is no beginning of a word');
}
