export default async function check(ctx, t) {
  const size = async (selector) => px(await ctx.style(selector, 'font-size'));
  const sizes = async () => [await size('.title'), await size('.lead'), await size('.btn'), await size('.btn-large')];

  t.equal(await sizes(), [32, 18, 16, 24], 'By default the sizes are as before: 32, 18, 16 and 24 px', 'With the default font size the four sizes must stay 32, 18, 16 and 24 px.');
  const small = await ctx.style('.btn:not(.btn-large)', ['padding-top', 'padding-left']);
  const large = await ctx.style('.btn-large', ['padding-top', 'padding-left']);
  t.ok(small['padding-top'] === '8px' && small['padding-left'] === '16px', 'The normal button keeps 8px 16px of padding', `The normal button's padding is ${small['padding-top']} ${small['padding-left']}.`);
  t.ok(large['padding-top'] === '12px' && large['padding-left'] === '24px', 'The large button\'s padding grew with its text: 12px 24px', `The large button's padding is ${large['padding-top']} ${large['padding-left']}, the same as the small one. In em it would follow the button's own font size.`);

  // A user who set their browser's font size to 20px.
  await ctx.setAttr('html', 'style', 'font-size: 20px');
  const bigger = await sizes();
  t.equal(bigger, [40, 22.5, 20, 30], 'With a 20px browser font size, every text grows: 40, 22.5, 20 and 30 px', `With the browser's font size at 20px the sizes are ${bigger.join(', ')} px. A size in px ignores the user's setting; in rem it follows.`);
  t.ok((await ctx.style('.btn:not(.btn-large)', 'padding-left')) === '20px', 'And the padding grows with it');
}
