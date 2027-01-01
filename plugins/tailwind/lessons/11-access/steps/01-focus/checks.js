export default async function check(ctx, t) {
  const shown = async () => {
    const b = await ctx.box('#skip');
    const s = await ctx.style('#skip', ['opacity', 'visibility', 'display']);
    return b.width > 40 && b.height > 15 && b.right > 0 && b.bottom > 0 && b.left < 1280 && s.opacity !== '0' && s.visibility === 'visible' && s.display !== 'none';
  };
  const skip = await ctx.el('#skip');
  if (!skip) return t.fail('The skip link is there', 'Keep the link with the id skip.');
  t.ok(!(await shown()), 'The skip link is invisible at rest', 'It shows before it has focus.');
  t.ok(skip.focusable && skip.name === 'Skip to the content', 'The keyboard can still reach it', 'It can’t get focus. Hide it from the eye only.');
  await ctx.force('#skip', 'focus');
  t.ok(await shown(), 'It appears when it has focus', 'With focus it is still invisible.');
  await ctx.force('#skip', null);

  const name = await ctx.name('#delete');
  t.ok(name === 'Delete draft', 'The icon button is named "Delete draft"', name ? `Its name is "${name}".` : 'It has no name: a screen reader says only "button".');
  const inside = (await ctx.all('#delete *')).filter((e) => e.text && e.visible && e.box.width > 2 && e.box.height > 2 && e.tag !== 'svg');
  t.ok(!inside.length && (await ctx.count('#delete svg')) === 1, 'One still sees only the icon', 'There is visible text in the button, or the icon is gone.');
  const box = await ctx.box('#delete');
  t.ok(box.width >= 39.5 && box.height >= 39.5, 'It is at least 2.5rem wide and high', `It is ${box.width} by ${box.height}px.`);
  for (const [sel, what] of [['#search', 'The search field'], ['#delete', 'The delete button']]) {
    const ring = await focusRing(ctx, sel);
    t.ok(ring.visible && ring.width >= 2, `${what} shows its focus`, ring.visible ? `The indicator is only ${ring.width}px thick.` : 'With keyboard focus there is no outline and no ring.');
  }
  await readable(ctx, t, ['#hint'], 'The hint reaches 4.5:1');
}
