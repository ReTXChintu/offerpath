export default async function check(ctx, t) {
  const mod = await ctx.load(['cosine', 'normalize']);
  if (!mod) return;
  const round = (x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 + 0 : x);
  const cos = (a, b) => round(mod.cosine(a, b));
  t.equal(cos([1, 2, 3], [1, 2, 3]), 1, 'A vector with itself: 1');
  t.equal(cos([1, 2], [10, 20]), 1, 'The same direction, ten times as long: still 1', `It gave ${cos([1, 2], [10, 20])}. Divide by both lengths.`);
  t.equal([cos([1, 0], [0, 5]), cos([1, 2], [-1, -2])], [0, -1], 'A right angle gives 0, the opposite direction −1');
  t.equal(cos([3, 4], [4, 3]), 0.96, '[3, 4] and [4, 3]: 0.96');
  t.equal([cos([0, 0], [1, 2]), cos([1, 2], [0, 0])], [0, 0], 'A vector of zeros gives 0, not NaN');
  let threw = false;
  try { mod.cosine([1, 2, 3], [1, 2]); } catch { threw = true; }
  t.ok(threw, 'Different numbers of dimensions: it throws', 'Two models were mixed. A number here would be a wrong answer without any warning.');

  const v = [3, 4];
  t.equal(mod.normalize(v)?.map?.(round), [0.6, 0.8], 'normalize([3, 4]) is [0.6, 0.8]');
  t.equal([v, mod.normalize([0, 0])], [[3, 4], [0, 0]], 'It returns a new list, and zeros stay zeros');
  const a = [2, 7, 1], b = [5, 1, 4];
  const dot = mod.normalize(a).reduce((s, x, i) => s + x * mod.normalize(b)[i], 0);
  t.equal(round(dot), cos(a, b), 'For normalised vectors the plain dot product is the cosine');

  const question = ctx.embed('How do I get my money back?');
  const texts = ['Refunds go back to your card.', 'Reset your password on the login page.', 'Export all bookings as a CSV file.'];
  const ranked = texts.map((text) => ({ text, score: mod.cosine(question, ctx.embed(text)) })).sort((x, y) => y.score - x.score);
  t.equal(ranked[0].text, texts[0], '"How do I get my money back?" is nearest to the text about refunds');
  t.info('The scores', ranked.map((r) => `${r.score.toFixed(2)} ${r.text}`).join(' · '));
}
