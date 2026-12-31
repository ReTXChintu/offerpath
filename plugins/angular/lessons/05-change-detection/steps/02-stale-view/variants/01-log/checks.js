export default async function check(ctx, t) {
  const { ImportLog, Importer } = await ctx.load('ImportLog', 'Importer');
  const view = await ctx.render(ImportLog);
  t.equal(view.text('p'), '0 lines', 'It starts with 0 lines');
  for (const [i, line] of ['a.csv done', 'b.csv done'].entries()) {
    ctx.inject(Importer).report(line);
    await ctx.settle();
    t.equal([view.text('p'), view.texts('li').at(-1)], [`${i + 1} lines`, line], `"${line}" reaches the page`, `${i + 1} lines were reported, and the page says "${view.text('p')}".`);
  }
}
