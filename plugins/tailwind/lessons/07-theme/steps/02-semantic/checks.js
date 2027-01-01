export default async function check(ctx, t) {
  const light = { page: 'rgb(241, 245, 249)', surface: 'rgb(255, 255, 255)', ink: 'rgb(15, 23, 42)', muted: 'rgb(71, 85, 105)', line: 'rgb(203, 213, 225)' };
  const dark = { page: 'rgb(2, 6, 23)', surface: 'rgb(15, 23, 42)', ink: 'rgb(241, 245, 249)', muted: 'rgb(148, 163, 184)', line: 'rgb(51, 65, 85)' };
  const page = async (want, label) => {
    const body = await ctx.style('body', ['background-color', 'color']);
    const card = await ctx.style('#card', ['background-color', 'border-top-color']);
    const muted = await ctx.style('#muted', 'color');
    const wrong = [
      ['bg-page', body['background-color'], want.page],
      ['text-ink', body.color, want.ink],
      ['bg-surface', card['background-color'], want.surface],
      ['border-line', card['border-top-color'], want.line],
      ['text-muted', muted, want.muted],
    ].filter(([, got, wanted]) => !sameColour(got, wanted));
    t.ok(!wrong.length, label, wrong.map(([name, got, wanted]) => `${name} gives ${got}, not ${wanted}`).join('; '));
  };
  const inset = async (label) => {
    const box = await ctx.style('#inset', ['background-color', 'color']);
    const muted = await ctx.style('#inset-muted', 'color');
    t.ok(sameColour(box['background-color'], dark.surface) && sameColour(box.color, dark.ink) && sameColour(muted, dark.muted), label, `Its background is ${box['background-color']} and its text ${box.color}. Is the variable looked up on the box, or on the root?`);
  };
  await page(light, 'data-theme="light": all five colours');
  await inset('The inset box is dark on the light page');
  await ctx.setAttr('html', 'data-theme', 'dark');
  await page(dark, 'data-theme="dark": all five colours');
  await inset('The inset box is dark on the dark page');
  const css = ctx.css.replace(/\/\*[\s\S]*?\*\//g, '').toLowerCase();
  const twice = ['#475569', '#cbd5e1', '#94a3b8', '#334155', '#020617'].filter((hex) => css.split(hex).length > 2);
  t.ok(!twice.length, 'No colour value is written twice', `${twice.join(', ')} ${twice.length === 1 ? 'is' : 'are'} there more than once. Point to the variable instead.`);
}
