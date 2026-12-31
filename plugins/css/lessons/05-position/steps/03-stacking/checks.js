export default async function check(ctx, t) {
  for (const view of [LAPTOP, PHONE]) {
    const top = await ctx.topAt('.menu', view);
    t.ok(!!top && (top.self || top.inside), `The menu is in front of the hero at ${view.width} px`, top ? `In the middle of the menu, the element on top is <${top.tag}${top.classes.length ? ` class="${top.classes.join(' ')}"` : ''}>, not the menu. The menu's 9999 only counts inside the bar's stacking context.` : 'The menu is not visible.');
  }
  const menu = await ctx.style('.menu', ['z-index', 'position']);
  t.ok(menu['z-index'] === '9999' && menu.position === 'absolute', 'The menu\'s rule is unchanged', 'Leave the menu at z-index: 9999. A bigger number there changes nothing.');
  const bar = await ctx.box('.bar');
  const hero = await ctx.box('.hero');
  t.ok(near(hero.top, bar.bottom - 8), 'The hero still slides 8px under the bar', 'Keep the hero\'s negative margin.');
  const logo = await ctx.topAt('.logo');
  t.ok(!!logo && (logo.self || logo.inside), 'The bar is still in front of the hero where they overlap');
}
