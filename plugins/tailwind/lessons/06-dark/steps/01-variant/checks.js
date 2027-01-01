export default async function check(ctx, t) {
  await looks(ctx, t, '#card', { 'background-color': { colour: 'white' }, 'border-top-color': { colour: 'slate-200' } }, 'The light card is unchanged');
  await looks(ctx, t, '#title', { color: { colour: 'slate-900' } }, 'The light title is unchanged');
  await readable(ctx, t, ['#title', '#text', '#link'], 'Light: every text reaches 4.5:1');
  await ctx.emulate({ scheme: 'dark' });
  await looks(ctx, t, 'body', { 'background-color': { colour: 'slate-950' } }, 'Dark: the page is slate-950');
  await looks(ctx, t, '#card', { 'background-color': { colour: 'slate-900' }, 'border-top-color': { colour: 'slate-700' } }, 'Dark: the card is slate-900 with a slate-700 border');
  await looks(ctx, t, '#title', { color: { colour: 'slate-50' } }, 'Dark: the title is slate-50');
  await readable(ctx, t, ['#title', '#text', '#link'], 'Dark: every text reaches 4.5:1');
}
