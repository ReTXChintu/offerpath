export default async function check(ctx, t) {
  const bg = (sel) => ctx.style(sel, 'background-color');
  t.ok(isColour(await bg('#buy'), 'blue-600'), 'blue-600 at rest', `At rest the background is ${await bg('#buy')}.`);
  await ctx.force('#buy', 'hover');
  t.ok(isColour(await bg('#buy'), 'blue-500'), 'blue-500 when hovered', `Hovered, the background is ${await bg('#buy')}.`);
  await ctx.force('#buy', 'active');
  t.ok(isColour(await bg('#buy'), 'blue-700'), 'blue-700 while pressed', `Pressed (and hovered, as with a mouse), the background is ${await bg('#buy')}.`);
  const ring = await focusRing(ctx, '#buy');
  t.ok(ring.visible && ring.width >= 2, 'A focus indicator for the keyboard', ring.visible ? `It is only ${ring.width}px thick.` : 'With keyboard focus there is no outline and no ring.');
  await ctx.force('#buy', 'focus');
  const mouse = await ctx.style('#buy', ['outline-style', 'outline-width', 'box-shadow']);
  const shown = (mouse['outline-style'] !== 'none' && px(mouse['outline-width']) >= 1) || /0px 0px 0px [1-9]/.test(mouse['box-shadow']);
  t.ok(!shown, 'No ring after a mouse click', 'Focused with the mouse it shows a ring as well. One of the two focus variants is only for the keyboard.');
  await looks(ctx, t, '#sold', { opacity: '0.5', cursor: 'not-allowed' }, 'Disabled: half transparent, cursor not-allowed');
  await ctx.force('#sold', 'hover');
  t.ok(isColour(await bg('#sold'), 'blue-600'), 'A disabled button doesn’t react to the mouse', `Hovered, the disabled button turns ${await bg('#sold')}.`);
  await ctx.force('#sold', null);
  const [a, b] = await ctx.attrs('button', 'class');
  const set = (s) => String(s ?? '').split(/\s+/).filter(Boolean).sort().join(' ');
  t.ok(set(a) === set(b), 'Both buttons have the same classes', 'The state should come from the attribute, not from different class lists.');
}
