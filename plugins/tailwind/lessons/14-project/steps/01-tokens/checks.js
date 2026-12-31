export default async function check(ctx, t) {
  const light = { page: 'rgb(248, 250, 252)', surface: 'rgb(255, 255, 255)', ink: 'rgb(15, 23, 42)', muted: 'rgb(71, 85, 105)', line: 'rgb(203, 213, 225)', accent: 'rgb(67, 56, 202)', 'on-accent': 'rgb(255, 255, 255)' };
  const dark = { page: 'rgb(11, 17, 32)', surface: 'rgb(21, 30, 50)', ink: 'rgb(241, 245, 249)', muted: 'rgb(163, 177, 198)', line: 'rgb(51, 65, 92)', accent: 'rgb(165, 180, 252)', 'on-accent': 'rgb(30, 27, 75)' };
  const roles = async () => ({
    page: await ctx.style('body', 'background-color'),
    ink: await ctx.style('body', 'color'),
    surface: await ctx.style('#card', 'background-color'),
    line: await ctx.style('#card', 'border-top-color'),
    muted: await ctx.style('#muted', 'color'),
    accent: await ctx.style('#buy', 'background-color'),
    'on-accent': await ctx.style('#buy', 'color'),
  });
  const compare = async (want, label) => {
    const got = await roles();
    const wrong = Object.keys(want).filter((r) => !sameColour(got[r], want[r]));
    t.ok(!wrong.length, label, wrong.map((r) => `${r} is ${got[r]}, not ${want[r]}`).join('; ') + '.');
  };
  await compare(light, 'Light: all seven colours');
  await ctx.setAttr('html', 'data-theme', null);
  await compare(light, 'Light is the default, without the attribute');
  await ctx.setAttr('html', 'data-theme', 'dark');
  await compare(dark, 'Dark: all seven colours');
  t.ok(/dark/.test(await ctx.style('html', 'color-scheme')) && !/light/.test(await ctx.style('html', 'color-scheme')), 'Dark also sets color-scheme', `color-scheme is ${await ctx.style('html', 'color-scheme')}.`);
  const own = async (sel, want, label) => {
    const s = await ctx.style(sel, ['background-color', 'color', 'border-top-color']);
    t.ok(sameColour(s['background-color'], want.surface) && sameColour(s.color, want.ink) && sameColour(s['border-top-color'], want.line), label, `Its background is ${s['background-color']} and its text ${s.color}.`);
  };
  await own('#inset-light', light, 'A light box on the dark page');
  await ctx.setAttr('html', 'data-theme', 'light');
  await own('#inset', dark, 'A dark box on the light page');
  await looks(ctx, t, '#card', { 'border-top-left-radius': 16 }, 'rounded-plan is 1rem');
  await looks(ctx, t, '#price', { 'font-size': 40 }, 'text-price is 2.5rem');
}
