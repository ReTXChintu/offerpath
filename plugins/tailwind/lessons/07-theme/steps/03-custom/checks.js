export default async function check(ctx, t) {
  const size = async () => {
    const b = await ctx.box('#close');
    return [b.width, b.height];
  };
  const mouse = await size();
  t.ok(near(mouse[0], 32) && near(mouse[1], 32), 'With a mouse the button is 2rem', `It is ${mouse.join(' by ')}px.`);
  await ctx.emulate({ pointer: 'touch' });
  const touch = await size();
  t.ok(near(touch[0], 44) && near(touch[1], 44), 'On a touch screen it is 2.75rem', `It is ${touch.join(' by ')}px. Does Tailwind know tap-area, or only your style sheet?`);
  await ctx.emulate({});
  const bg = () => ctx.style('#close', 'background-color');
  t.ok(isColour(await bg(), 'slate-800'), 'At rest nothing changes', `The background is ${await bg()}.`);
  for (const [state, label] of [['hover', 'hocus: applies on hover'], ['focus-visible', 'hocus: applies with keyboard focus']]) {
    await ctx.force('#close', state);
    const button = isColour(await bg(), 'blue-600');
    await ctx.force('#help', state);
    const link = (await ctx.style('#help', 'text-decoration-line')).includes('underline');
    t.ok(button && link, label, 'The button and the link don’t react.');
  }
  await ctx.force('#close', 'focus');
  t.ok(isColour(await bg(), 'slate-800'), 'But not on focus from a mouse click', 'It also applies to plain :focus.');
}
