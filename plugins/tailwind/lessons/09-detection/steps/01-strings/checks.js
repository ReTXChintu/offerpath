export default async function check(ctx, t) {
  const code = loadOrFail(ctx, t, ctx.files['component.js'], ['badgeClass']);
  if (!code) return;
  for (const [status, colour] of [['paid', 'green-700'], ['pending', 'amber-700'], ['failed', 'red-700'], ['draft', 'slate-700']]) {
    const classes = code.badgeClass(status);
    if (typeof classes !== 'string') return t.fail('badgeClass returns class names', `For "${status}" it returns ${JSON.stringify(classes)}, not a string.`);
    // Give the badge what the function returns, as the server does.
    await ctx.setAttr(`#${status}`, 'class', classes);
    const s = await ctx.style(`#${status}`, ['background-color', 'padding-left', 'font-size', 'border-top-left-radius']);
    const label = status === 'draft' ? 'Any other status: slate-700' : `${status}: ${colour}`;
    t.ok(isColour(s['background-color'], colour), label, `badgeClass('${status}') returns "${classes}", and the badge’s background is ${s['background-color']}. Is the whole class name written in component.js?`);
    if (status === 'draft') t.ok(near(px(s['padding-left']), 12) && near(px(s['font-size']), 14) && px(s['border-top-left-radius']) > 100, 'The badge’s shape is unchanged', 'It should still have its padding, its size and its round ends.');
  }
  // The scanner has to find the names in the file, so nothing may depend on the page around it.
  t.ok(!/@source/.test(ctx.files['component.js']), 'Solved in the component', 'Fix the class names, not the scanner.');
}
