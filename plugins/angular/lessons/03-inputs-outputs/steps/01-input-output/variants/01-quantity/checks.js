export default async function check(ctx, t) {
  const { Stepper, Order } = await ctx.load('Stepper', 'Order');
  const got = [];
  const host = await ctx.host('<app-stepper [value]="4" [min]="4" (changed)="got($event)" />', {
    imports: [Stepper],
    props: { got: (v) => got.push(v) },
  });
  t.equal(host.text('b'), '4', 'It shows the value it is given');
  t.ok(host.el('.less').disabled, 'At the minimum − is disabled', 'min is 4 and the value is 4, and − can still be pressed.');
  await host.click('.more');
  t.equal(got, [5], '+ tells the parent the new number', got.length ? `The parent got ${got[0]}.` : 'The parent heard nothing.');
  t.equal(host.text('b'), '4', 'It keeps no number of its own', 'The parent did not change the value, and the stepper shows another one.');
  ctx.reset();
  const view = await ctx.render(Order);
  t.equal([...view.texts('b'), view.text('p')], ['2', '3', 'Total: 5'], 'The order shows its lines and the total');
  await view.click(view.all('.more')[1]);
  await view.click(view.all('.less')[0]);
  await view.click(view.all('.less')[0]);
  t.equal([...view.texts('b'), view.text('p')], ['0', '4', 'Total: 4'], 'The steppers change their own line, and the total follows');
  t.ok(view.all('.less')[0].disabled, 'Without a min the minimum is 0');
}
