export default async function check(ctx, t) {
  await fits(ctx, t, PHONE);
  const row = await ctx.box('.row', PHONE);
  const avatar = await ctx.box('.avatar', PHONE);
  const text = await ctx.box('.text', PHONE);
  const title = await ctx.box('.title', PHONE);
  const button = await ctx.box('.btn', PHONE);

  // 12px of padding and a 1px border on each side of the row.
  t.ok(button.right <= row.right - 12, 'The button is inside the card on a phone', `The button ends at ${round(button.right)} px, but the card ends at ${round(row.right)} px: the title pushes it out.`);
  t.ok(near(avatar.width, 40, 0.5) && near(avatar.height, 40, 0.5), 'The avatar is 40 by 40 px', `The avatar is ${round(avatar.width)} by ${round(avatar.height)} px: flex items shrink unless told not to.`);
  t.ok(title.right <= text.right + 0.5 && text.right <= button.left - 11, 'The title ends before the button', `The text block is ${round(text.width)} px wide, as wide as the whole title: a flex item is at least as wide as its content.`);
  const style = await ctx.style('.title', ['text-overflow', 'white-space', 'overflow-x']);
  t.ok(style['text-overflow'] === 'ellipsis' && style['white-space'] === 'nowrap' && style['overflow-x'] === 'hidden' && title.height < 30, 'The title is one line that ends with "…"', 'Keep the title\'s rule: nowrap, overflow hidden and text-overflow ellipsis.');

  const wide = await ctx.box('.btn', LAPTOP);
  const wideRow = await ctx.box('.row', LAPTOP);
  t.ok(near(wide.right, wideRow.right - 13, 1.5), 'On a laptop the text block still takes the free space', 'Keep flex: 1 on the text block, so the button stays at the right edge.');
}
