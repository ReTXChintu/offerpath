export default async function check(ctx, t) {
  const btn = await ctx.style('.btn', ['color', 'text-decoration-line']);
  t.ok(rgb(btn.color) === 'rgb(7,16,43)', 'The button text is dark', `The button's text is ${btn.color}: the article's link colour still beats .btn.`);
  t.ok(btn['text-decoration-line'] === 'none', 'The button is not underlined', 'The button is still underlined: the article\'s default still beats .btn.');

  const link = await ctx.style('p a', ['color', 'text-decoration-line']);
  t.ok(rgb(link.color) === 'rgb(163,184,250)' && link['text-decoration-line'] === 'underline', 'The ordinary link keeps its default look', 'The link in the paragraph should stay light blue and underlined.');

  const rules = mine(await ctx.rules());
  const defaults = rules.find((r) => r.selector.trim().startsWith(':where(') && r.declarations.color === 'rgb(163, 184, 250)');
  t.ok(!!defaults, 'The default rule has zero specificity', 'Wrap the whole selector of the default link rule in :where(…), so it weighs nothing.');
  t.ok(rulesFor(rules, '.btn').length === 1 && !rules.some((r) => /\.btn/.test(r.selector) && r.selector.trim() !== '.btn'), 'The button selector is still just .btn', 'Leave .btn as it is. The fix is to make the default weaker, not the button stronger.');
  noImportant(t, rules);
}
