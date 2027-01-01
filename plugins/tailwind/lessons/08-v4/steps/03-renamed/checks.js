export default async function check(ctx, t) {
  await looks(ctx, t, '#backdrop', { 'background-color': { colour: 'black', alpha: 0.5 } }, 'The backdrop is black at 50%');
  await looks(ctx, t, '#panel', { 'border-top-width': 1, 'border-top-color': { colour: 'gray-200' }, 'border-top-left-radius': 4 }, 'The panel: a gray-200 border and a 0.25rem radius');
  const shadow = String(await ctx.style('#panel', 'box-shadow'));
  // Tailwind stacks empty shadows (0px 0px 0px 0px) in front of the real one.
  const layers = shadow.split(/,(?![^(]*\))/).map((s) => s.trim()).filter((s) => !/ 0px 0px 0px 0px$/.test(s));
  t.ok(layers.length === 1 && /0px 1px 2px 0px$/.test(layers[0]) && near((colourOf(/^\w+\([^)]*\)/.exec(layers[0])?.[0]) ?? { alpha: 1 }).alpha, 0.05, 0.01), 'The panel has the smallest shadow, 0 1px 2px at 5%', `Its shadow is ${layers.join(', ') || 'none'}.`);
  const rest = await ctx.style('#email', 'box-shadow');
  await ctx.force('#email', 'focus-visible');
  const ring = String(await ctx.style('#email', 'box-shadow')).split(/,(?![^(]*\))/).map((s) => s.trim()).find((s) => /0px 0px 0px 3px$/.test(s));
  const outline = await ctx.style('#email', ['outline-style', 'outline-width', 'outline-color']);
  const asOutline = outline['outline-style'] === 'solid' && near(px(outline['outline-width']), 3, 0.1);
  t.ok(!!ring || asOutline, 'A 3px ring on focus', `Focused, the shadow is ${await ctx.style('#email', 'box-shadow')}.`);
  t.ok(isColour(asOutline && !ring ? outline['outline-color'] : /^\w+\([^)]*\)/.exec(ring ?? '')?.[0], 'blue-500'), 'The ring is blue-500', 'Its colour is not blue-500. The ring no longer brings a colour of its own.');
  t.ok(!/0px 0px 0px [1-9]/.test(rest), 'No ring at rest', 'The field shows a ring before it has focus.');
}
