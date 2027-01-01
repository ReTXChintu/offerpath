export default async function check(ctx, t) {
  const on = { color: { colour: 'white' }, 'border-bottom-width': 2, 'border-bottom-style': 'solid', 'border-bottom-color': { colour: 'sky-400' } };
  await looks(ctx, t, '#tab-2', on, 'The selected tab: white, with a 2px sky-400 line');
  await looks(ctx, t, '#tab-1', { color: { colour: 'slate-400' }, 'border-bottom-width': 2 }, 'The others: slate-400, with the line’s space kept');
  const line = colourOf(await ctx.style('#tab-1', 'border-bottom-color'));
  t.ok(!!line && line.alpha === 0, 'The others’ line is transparent', 'Their bottom border has a colour.');
  // Select another tab the way a script would: by its attribute alone.
  await ctx.setAttr('#tab-2', 'aria-selected', 'false');
  await ctx.setAttr('#tab-3', 'aria-selected', 'true');
  await looks(ctx, t, '#tab-3', on, 'Selecting another tab moves the look');
  await looks(ctx, t, '#tab-2', { color: { colour: 'slate-400' } }, 'And the old one lets go of it');
  // A rotation by rotate or by transform: both turn the box's own axes.
  const turned = async () => {
    const s = await ctx.style('#chevron', ['rotate', 'transform']);
    return /180deg|^-1 /.test(s.rotate) || /matrix\(-1, 0, 0, -1|matrix\(-1, (?:-?\d[\d.e-]*), (?:-?\d[\d.e-]*), -1/.test(s.transform);
  };
  t.ok(await turned(), 'The chevron points up while the menu is open', 'With aria-expanded="true" on the button, the chevron isn’t turned by 180 degrees.');
  await ctx.setAttr('#menu', 'aria-expanded', 'false');
  t.ok(!(await turned()), 'And down when it is closed', 'With aria-expanded="false" the chevron is still turned.');
}
