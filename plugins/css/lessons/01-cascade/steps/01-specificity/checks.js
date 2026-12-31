export default async function check(ctx, t) {
  const active = await ctx.style('a.active', ['color', 'text-decoration-line']);
  t.ok(rgb(active.color) === 'rgb(120,150,248)', 'The active link is blue', `The active link's colour is ${active.color}: the grey of "#menu a" still wins (1,0,1 against your selector).`);
  t.ok(active['text-decoration-line'] === 'underline', 'The active link is underlined', 'The active link has no underline yet: text-decoration from "#menu a" still wins.');

  const others = await ctx.styles('#menu a:not(.active)', ['color', 'text-decoration-line']);
  t.ok(others.length === 2 && others.every((o) => rgb(o.color) === 'rgb(169,178,195)' && o['text-decoration-line'] === 'none'), 'The other links stay grey, without an underline', 'Only the active link changes. The other two keep the grey colour and no underline.');

  const rules = await ctx.rules();
  noImportant(t, rules);
  t.ok((await ctx.style('#menu', 'display')) === 'flex', 'The menu is still a row');
}
