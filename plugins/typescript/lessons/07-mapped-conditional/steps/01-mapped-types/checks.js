export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['validate']);
  if (!mod) return;
  const rules = { name: (v) => (v.trim() ? null : 'is required'), age: (v) => (v >= 18 ? null : 'must be 18 or more') };
  eq(t, mod.validate({ name: ' ', age: 16 }, rules), ['name: is required', 'age: must be 18 or more'], 'validate lists each failed field');
  eq(t, mod.validate({ name: 'Asha', age: 30 }, rules), [], 'A valid form has no errors');
  await typeTest(ctx, t, 'Every field needs a validator', `
const __form = { name: 'Asha', age: 30 };
validate(__form, { name: (v) => (v ? null : 'required'), age: (v) => (v > 0 ? null : 'bad') });
// @ts-expect-error
validate(__form, { name: () => null });
`, 'Validators<T> should have one entry for each key of T.');
  await typeTest(ctx, t, 'Each validator gets its own field type', `
const __form2 = { name: 'Asha', age: 30 };
// @ts-expect-error
validate(__form2, { name: () => null, age: (v) => (v.toUpperCase() ? null : 'x') });
`, 'The age validator should receive a number, so calling a string method on it is an error.');
}
