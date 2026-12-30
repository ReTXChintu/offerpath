export default async function check(ctx, t) {
  const style = await ctx.style('.btn', ['transition-property', 'transition-duration']);
  const props = style['transition-property'].split(',').map((p) => p.trim());
  const seconds = style['transition-duration'].split(',').map((d) => (d.trim().endsWith('ms') ? parseFloat(d) / 1000 : parseFloat(d)));
  t.ok(!props.includes('all'), 'The transition no longer animates "all"', 'transition: all animates every property that ever changes. Name the two you mean.');
  t.ok(props.includes('background-color') && props.includes('transform') && props.length === 2, 'It animates background-color and transform, nothing else', `The transition animates: ${props.join(', ')}.`);
  t.ok(seconds.every((s) => near(s, 0.15, 0.001)), 'Both take 150ms', `The durations are ${style['transition-duration']}. Interface feedback should take about 150ms.`);

  const rules = mine(await ctx.rules());
  const hover = rulesFor(rules, '.btn:hover')[0];
  t.ok(!!hover && 'background-color' in hover.declarations && 'transform' in hover.declarations, 'The hover rule is still there', 'Keep the .btn:hover rule as it was.');
  const removed = rules.filter((r) => outlineOf(r).style === 'none');
  t.ok(removed.length === 0, 'No rule removes the focus outline', removed.length ? `"${removed[0].selector}" sets the outline to none, so keyboard users cannot see where they are.` : '');
  const focus = rules.find((r) => /\.btn:focus-visible/.test(r.selector));
  t.ok(!!focus && outlineOf(focus).style === 'solid' && outlineOf(focus).width >= 2, 'Keyboard focus shows a solid outline of 2px or more', focus ? 'The :focus-visible rule needs a solid outline of at least 2px.' : 'Add a rule for .btn:focus-visible with a visible outline.');
}
