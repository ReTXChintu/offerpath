export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /\bany\b/), 'No `any`', 'Replace every any with a type parameter.');
  const mod = loadTs(ctx, t, ['first', 'last']);
  if (!mod) return;
  eq(t, [mod.first([1, 2, 3]), mod.last([1, 2, 3]), mod.first([])], [1, 3, undefined], 'first and last return the right elements');
  await typeTest(ctx, t, 'first keeps the element type', `
const __a: number | undefined = first([1, 2]);
const __b: string | undefined = last(['x']);
// @ts-expect-error
const __c: string | undefined = first([1, 2]);
`, 'The result type should follow the array you pass in.');
  await typeTest(ctx, t, 'The result may be undefined', `
// @ts-expect-error
const __d: number = first([1, 2]);
`, 'Include undefined in the return type: an empty array has no first element.');
}
