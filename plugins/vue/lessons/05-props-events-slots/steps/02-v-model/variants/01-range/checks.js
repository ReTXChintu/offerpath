export default async function check(ctx, t) {
  const { SalaryRange } = await ctx.load('SalaryRange');
  const view = await ctx.host('<SalaryRange v-model:from="low" v-model:to="high" /><b>{{ low }}-{{ high }}</b>', {
    components: { SalaryRange },
    state: { low: 12, high: 18 },
  });
  const now = () => [view.text('b'), view.text('p')];
  t.equal([view.value('.from'), view.value('.to'), view.text('p')], ['12', '18', '12 to 18 lakh'], 'Both fields and the text show the models');
  await view.type('.from', '14');
  t.equal(now(), ['14-18', '14 to 18 lakh'], 'from changes the parent’s value');
  await view.type('.to', '20');
  t.equal(now(), ['14-20', '14 to 20 lakh'], 'So does to');
  await view.type('.from', '25');
  t.equal(now(), ['25-25', '25 to 25 lakh'], 'Raising from above to takes to along');
  await view.type('.to', '10');
  t.equal(now(), ['10-10', '10 to 10 lakh'], 'Lowering to below from takes from along');
  await view.type('.from', '');
  t.equal(now(), ['10-10', '10 to 10 lakh'], 'An emptied field changes nothing');
  t.ok(typeof view.state.low === 'number' && typeof view.state.high === 'number', 'The parent gets numbers, not text');
}
