export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['object', 'string', 'number', 'userSchema']);
  if (!mod) return;
  const { userSchema } = mod;
  const input = { name: 'Asha', age: 30, isAdmin: true };
  const ok = attempt(() => userSchema.parse(input));
  if (ok.error) t.fail('A valid user is returned, without unknown keys', `It threw: ${ok.error.message}`);
  else {
    eq(t, ok.value, { name: 'Asha', age: 30 }, 'A valid user is returned, without unknown keys', 'isAdmin is not in the shape, so it should be dropped.');
    t.ok(ok.value !== input, 'It returns a new object', 'parse returned the input itself. Build a new object with only the shape\'s keys.');
  }
  const bad = [
    [{ name: 'Asha', age: '30' }, 'age: Expected a number', 'a string age'],
    [{ age: 30 }, 'name: Expected a string', 'a missing name'],
    [null, 'Expected an object', 'null'],
    [[1, 2], 'Expected an object', 'an array'],
    ['Asha', 'Expected an object', 'a string'],
  ];
  for (const [value, message, what] of bad) {
    const r = attempt(() => userSchema.parse(value));
    if (!r.error) t.fail(`Refuses ${what}`, `It returned ${show(r.value)}. It should throw Error('${message}').`);
    else eq(t, r.error.message, message, `Refuses ${what}`);
  }
  await typeTest(ctx, t, 'User comes from the schema', `
const __u: User = { name: 'Asha', age: 30 };
// @ts-expect-error
const __b: User = { name: 'Asha', age: '30' };
// @ts-expect-error
const __c: User = { name: 'Asha' };
`, 'Derive User with Infer, and type object() so its result follows the shape.');
  await typeTest(ctx, t, 'object() works for any shape', `
const __p = object({ title: string(), price: number() }).parse({});
const __t: string = __p.title;
const __n: number = __p.price;
`);
}
