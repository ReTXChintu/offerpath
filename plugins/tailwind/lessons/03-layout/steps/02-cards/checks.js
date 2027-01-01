export default async function check(ctx, t) {
  // 1000 px is between the named breakpoints: only a grid that counts for itself has 3 there and 4 at 1020.
  for (const [width, want] of [[375, 1], [600, 2], [768, 3], [980, 3], [1020, 4], [1280, 5]]) {
    const got = columns(await ctx.boxes('#cards > li', { width }));
    t.ok(got === want, `${plural(want, 'column')} at ${width} px`, `At ${width} px there ${got === 1 ? 'is' : 'are'} ${plural(got, 'column')}, not ${want}.`);
  }
  await looks(ctx, t, '#cards', { 'column-gap': 24, 'row-gap': 24 }, 'A gap of 1.5rem');
  const list = await ctx.box('#cards');
  const last = Math.max(...(await ctx.boxes('#cards > li')).map((b) => b.right));
  t.ok(near(last, list.right), 'The columns share the leftover space', `The cards end at ${last}px, the list at ${list.right}px.`);
  utilitiesOnly(ctx, t);
}
