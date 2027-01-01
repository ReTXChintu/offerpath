export default async function check(ctx, t) {
  const { suggest } = await ctx.load(['suggest']);
  await ctx.products();
  const type = (s) => ctx.call(`Typing "${s}"`, () => suggest(ctx.client, s));
  const mo = await type('mo');
  t.ok(Array.isArray(mo) && mo.length === 5 && mo.every((n) => /\bmo/i.test(n)), '"mo" finds five names with a word that begins with mo', `It returned ${ctx.show(mo)}`);
  t.equal(await type('wireless keyb'), ['Wireless keyboard', 'Compact wireless keyboard for tablets'], '"wireless keyb" finds the wireless keyboards, and no mouse');
  t.equal((await type('mouse')).filter((n) => /monitor/i.test(n)), [], '"mouse" finds no monitors');
  t.equal(await type('NOISE canc'), ['Noise cancelling headphones'], 'Upper case makes no difference');
  t.equal(await type('wire keyb'), [], 'Only the last word may be unfinished');
  t.equal(await type(''), [], 'Nothing typed, nothing suggested');
}
