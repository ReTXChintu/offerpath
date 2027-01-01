export default async function check(ctx, t) {
  for (const view of [PHONE, LAPTOP]) {
    const at = `at ${view.width} px`;
    const [icon, info, open, row, name] = await Promise.all(['#icon', '#info', '#open', '#row', '#name'].map((s) => ctx.box(s, view)));
    if (!icon || !info || !open || !row || !name) return t.fail('The row is complete', 'Keep the ids: #row, #icon, #info, #name and #open.');
    t.ok(icon.right <= info.left && info.right <= open.left && near(centerY(icon), centerY(info), 2) && near(centerY(info), centerY(open), 2), `One row, centred ${at}`, `${at}: the icon, the text and the button are not side by side on one middle line.`);
    t.ok(near(info.left - icon.right, 12) && near(open.left - info.right, 12), `0.75rem between them ${at}`, `The gaps are ${round(info.left - icon.right)}px and ${round(open.left - info.right)}px, not 12px. Does the text block take the free space?`);
    t.ok(near(icon.width, 40), `The icon keeps its 40px ${at}`, `The icon is ${icon.width}px wide.`);
    t.ok(near(open.right, row.right - 16), `The button is at the right edge, inside the row ${at}`, `The button ends at ${open.right}px and the row’s padding at ${row.right - 16}px.`);
  }
  const phone = await ctx.box('#name', PHONE);
  const style = await ctx.style('#name', ['overflow-x', 'text-overflow', 'white-space'], PHONE);
  t.ok(phone.width < 260 && style['overflow-x'] === 'hidden' && style['text-overflow'] === 'ellipsis' && style['white-space'] === 'nowrap', 'The long name ends with an ellipsis on a phone', `On a phone the name is ${phone.width}px wide.`);
  const wide = (await ctx.box('#open', LAPTOP)).width;
  const narrow = (await ctx.box('#open', PHONE)).width;
  t.ok(near(wide, narrow), 'The button keeps its size on a phone', `It is ${wide}px wide on a laptop and ${narrow}px on a phone.`);
  await fits(ctx, t, PHONE);
}
