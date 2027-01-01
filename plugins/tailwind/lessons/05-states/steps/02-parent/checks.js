export default async function check(ctx, t) {
  const line = () => ctx.style('#title', 'text-decoration-line');
  const left = async (sel) => (await ctx.box(sel)).left;
  const arrow = await left('#arrow');
  t.ok((await line()) === 'none', 'No underline at rest', 'The title is underlined before anyone hovers it.');
  await ctx.force('#card', 'hover');
  t.ok((await line()).includes('underline'), 'Hovering the card underlines the title', 'With the mouse anywhere on the card, the title has no underline. Which element is hovered, and which one reacts?');
  const moved = round((await left('#arrow')) - arrow);
  t.ok(near(moved, 4, 0.6), 'Hovering the card moves the arrow by 0.25rem', `The arrow moves by ${moved}px, not 4px.`);
  await ctx.force('#card', null);

  await looks(ctx, t, '#track', { 'background-color': { colour: 'slate-600' } }, 'The track is slate-600 when off');
  const off = await left('#knob');
  await ctx.setAttr('#box', 'checked', '');
  await looks(ctx, t, '#track', { 'background-color': { colour: 'blue-600' } }, 'The track is blue-600 when on');
  const slid = round((await left('#knob')) - off);
  t.ok(near(slid, 20, 0.6), 'The knob moves by 1.25rem when on', `The knob moves by ${slid}px, not 20px.`);
  const box = await ctx.el('#box');
  t.ok(box && box.focusable && box.name === 'Email alerts', 'It is still a checkbox for the keyboard and screen readers', 'Keep the checkbox in the page, only visually hidden.');
}
