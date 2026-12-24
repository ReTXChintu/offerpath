export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx, 'TypeScript accepts your code', 'sumTotals() only compiles once isOrder is a type guard.');
  t.ok(!uses(ctx.source, /\bany\b/), 'No `any`', 'Take the value as unknown.');
  const mod = loadTs(ctx, t, ['isOrder', 'sumTotals']);
  if (!mod) return;
  const cases = [
    [{ id: 'A1', total: 100, items: ['pen'] }, true, 'an order'],
    [{ id: 'A1', total: 100 }, false, 'no items'],
    [{ id: 1, total: 100, items: [] }, false, 'a number id'],
    [null, false, 'null'],
    ['', false, 'an empty string'],
  ];
  for (const [input, want, what] of cases) {
    const got = mod.isOrder(input);
    eq(t, got, want, `isOrder(${what}) is ${want}`, got !== true && got !== false ? `It returned ${show(got)}: return a real boolean.` : undefined);
  }
  eq(t, mod.sumTotals([{ id: 'A', total: 10, items: [] }, 'x', { id: 'B', total: 5, items: [] }, null]), 15, 'sumTotals adds only the orders');
  await typeTest(ctx, t, 'isOrder narrows unknown to Order', `
declare const __v: unknown;
if (isOrder(__v)) {
  const __n: number = __v.total;
}
`);
}
