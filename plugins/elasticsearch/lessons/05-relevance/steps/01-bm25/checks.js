/** The numbers in an explain tree, by the beginning of their description. */
function numbers(tree) {
  const out = {};
  const names = { 'n, ': 'n', 'N, ': 'N', 'freq,': 'freq', 'dl,': 'length', 'avgdl,': 'averageLength' };
  const walk = (e) => {
    for (const [start, name] of Object.entries(names)) if (e.description.startsWith(start)) out[name] = e.value;
    (e.details ?? []).forEach(walk);
  };
  walk(tree);
  return out;
}
export default async function check(ctx, t) {
  const { idf, bm25 } = await ctx.load(['idf', 'bm25']);
  const close = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-3;
  const a = await ctx.call('idf runs', () => idf(2, 7));
  t.ok(close(a, 1.1632), 'idf(2, 7) is 1.163', `Your idf(2, 7) is ${ctx.show(a)}. The logarithm is of 1 + 5.5 / 2.5.`);
  t.ok(close(idf(7, 7), 0.0645), 'A word that is everywhere is worth almost nothing', `Your idf(7, 7) is ${ctx.show(idf(7, 7))}, it should be 0.0645.`);
  const average = await ctx.call('bm25 runs', () => bm25({ freq: 1, length: 10, averageLength: 10, n: 2, N: 7 }));
  t.ok(close(average, 1.1632), 'Once, in a field of average length: the score is the idf', `Your score is ${ctx.show(average)}, it should be 1.1632.`);

  await ctx.products();
  for (const [field, word] of [['name', 'keyboard'], ['name', 'mouse'], ['description', 'charging'], ['description', 'light']]) {
    const res = await ctx.admin.search({ index: 'products', query: { match: { [field]: word } }, explain: true, size: 5 });
    const rows = res.hits.hits.map((h) => ({ sku: h._id, server: h._score, yours: bm25(numbers(h._explanation)) }));
    const bad = rows.find((r) => !close(r.yours, r.server));
    t.ok(!bad, `"${word}" in ${field}: your scores are the server's (${rows.length} products)`, bad && `${bad.sku} has a score of ${bad.server} on the server, and ${ctx.show(bad.yours)} with your formula, for ${ctx.show(numbers(res.hits.hits.find((h) => h._id === bad.sku)._explanation))}.`);
    if (field === 'name' && word === 'keyboard') ctx.output('"keyboard" in name', rows);
  }
  const often = [1, 2, 10, 100].map((freq) => bm25({ freq, length: 10, averageLength: 10, n: 2, N: 7 }));
  t.ok(often.every((x, i) => i === 0 || x > often[i - 1]) && often[3] < 2.2 * 1.1633, 'Repeating a word helps less and less', `The scores for 1, 2, 10 and 100 times are ${often.map((x) => Number(x).toFixed(2)).join(', ')}.`);
}
