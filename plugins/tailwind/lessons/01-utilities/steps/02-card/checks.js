export default async function check(ctx, t) {
  await looks(ctx, t, '#card', { 'padding-top': 24, 'padding-right': 24, 'padding-bottom': 24, 'padding-left': 24 }, 'The card has 1.5rem of padding');
  await looks(ctx, t, '#card', { 'border-top-left-radius': 12, 'background-color': { colour: 'slate-900' } }, 'Rounded corners on slate-900');
  await looks(ctx, t, '#card', { 'border-top-width': 1, 'border-left-width': 1, 'border-bottom-width': 1, 'border-top-style': 'solid', 'border-top-color': { colour: 'slate-700' } }, 'A 1px border in slate-700');
  const card = await ctx.box('#card');
  t.ok(card && near(card.width, 384), 'At most 24rem wide', `On a laptop the card is ${card && card.width}px wide, not 384px.`);
  await looks(ctx, t, '#name', { 'font-size': 20, 'font-weight': '600', color: { colour: 'white' } }, 'The name: 1.25rem, semibold, white');
  await looks(ctx, t, '#role', { 'font-size': 14, color: { colour: 'slate-400' } }, 'The role: 0.875rem, slate-400');
  const name = await ctx.box('#name');
  const role = await ctx.box('#role');
  // Margin, padding or a grid gap: what counts is the room between the two texts.
  const inner = px(await ctx.style('#role', 'padding-top')) + px(await ctx.style('#name', 'padding-bottom'));
  const gap = name && role ? round(role.top - name.bottom + inner) : 0;
  t.ok(near(gap, 4, 0.6), '0.25rem between the name and the role', `There are ${gap}px between them, not 4px.`);
  await fits(ctx, t, PHONE);
  utilitiesOnly(ctx, t);
}
