export default async function check(ctx, t) {
  const { YearsPicker } = await ctx.load('YearsPicker');
  const heard = [];
  const view = await ctx.render(YearsPicker, { props: { label: 'Vue', years: 3 }, on: { change: (n) => heard.push(n) } });
  t.equal(view.text('p'), 'Vue: 3 years', 'It shows the label and the years');
  await view.click('.more');
  t.equal(heard, [4], '+ emits change with 4');
  t.equal(view.text('p'), 'Vue: 3 years', 'The number stays until the parent changes it', `The parent still says 3, and the page shows "${view.text('p')}".`);
  await view.click('.less');
  t.equal(heard, [4, 2], '− emits change with 2');
  await view.set({ years: 8 });
  t.equal(view.text('p'), 'Vue: 8 years', 'A new number from the parent is shown');
  await view.set({ years: 0 });
  t.equal([view.el('.less').disabled, view.el('.more').disabled], [true, false], 'At 0 only − is disabled');
  await view.set({ years: 10 });
  t.equal([view.el('.less').disabled, view.el('.more').disabled], [false, true], 'At 10 only + is disabled');
  await view.set({ max: 12 });
  t.equal(view.el('.more').disabled, false, 'With max 12 there is room again');
}
