export default async function check(ctx, t) {
  const layers = await ctx.layers();
  const at = (name) => layers.indexOf(name);
  t.ok(['base', 'components', 'utilities'].every((name) => at(name) >= 0), 'The layers base, components and utilities exist', `The page declares these layers: ${layers.length ? layers.join(', ') : 'none'}.`);
  t.ok(at('base') >= 0 && at('base') < at('components') && at('components') < at('utilities'), 'Their order is base, components, utilities', `The layer order is: ${layers.join(', ') || 'none'}. The first @layer statement sets it, and the last layer wins.`);

  const rules = mine(await ctx.rules());
  const layerOf = (selector) => rulesFor(rules, selector)[0]?.layer ?? null;
  t.ok(layerOf('body') === 'base', 'The body rule is in base', `The body rule is in ${layerOf('body') ?? 'no layer'}.`);
  t.ok(['.card', '.card .note', '.card.is-open .panel'].every((s) => layerOf(s) === 'components'), 'The three card rules are in components', 'Put .card, .card .note and .card.is-open .panel in the components layer, with their selectors unchanged.');
  t.ok(layerOf('.hidden') === 'utilities', '.hidden is in utilities', `.hidden is in ${layerOf('.hidden') ?? 'no layer'}.`);
  const loose = rules.filter((r) => !r.layer);
  t.ok(loose.length === 0, 'No rule is left outside a layer', loose.length ? `"${loose[0].selector}" is outside every layer, and unlayered rules beat all layers.` : '');

  t.ok((await ctx.style('.panel', 'display')) === 'none', 'The panel is hidden: the later layer beat the more specific selector', 'The panel is still visible.');
  noImportant(t, rules);
}
