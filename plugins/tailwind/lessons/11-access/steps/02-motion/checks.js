export default async function check(ctx, t) {
  const lift = async () => {
    await ctx.force('#card', null);
    const rest = (await ctx.box('#card')).top;
    await ctx.force('#card', 'hover');
    const up = round(rest - (await ctx.box('#card')).top);
    const border = await ctx.style('#card', 'border-top-color');
    await ctx.force('#card', null);
    return { up, border };
  };
  const moving = async () => {
    const s = await ctx.style('#badge', ['animation-name', 'animation-duration', 'animation-play-state']);
    return s['animation-name'] !== 'none' && px(s['animation-duration']) > 0.05 && s['animation-play-state'] !== 'paused';
  };
  t.ok(await moving(), 'The badge bounces for most people', 'It no longer bounces for anyone.');
  const normal = await lift();
  t.ok(near(normal.up, 8, 0.6), 'The card moves up on hover for most people', `It moves by ${normal.up}px, not 8px.`);
  t.ok(isColour(normal.border, 'sky-400'), 'And its border turns sky-400', `The border is ${normal.border}.`);
  await ctx.emulate({ motion: 'reduce' });
  t.ok(!(await moving()), 'Reduced motion: the badge stands still', 'It still bounces.');
  const calm = await lift();
  t.ok(near(calm.up, 0, 0.2), 'Reduced motion: the card doesn’t move', `It still moves by ${calm.up}px.`);
  t.ok(isColour(calm.border, 'sky-400'), 'Reduced motion: the border still changes', `The border is ${calm.border}. A change of colour is not movement.`);
}
