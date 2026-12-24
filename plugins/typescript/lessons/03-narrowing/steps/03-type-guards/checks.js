export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx, 'TypeScript accepts your code', 'names() only compiles once isUser is a type guard.');
  t.ok(!uses(ctx.source, /\bany\b/), 'No `any`', 'Take the value as unknown: any switches the checks off.');
  const mod = loadTs(ctx, t, ['isUser', 'names']);
  if (!mod) return;
  const cases = [
    [{ id: 1, name: 'Asha' }, true, 'a user'],
    [{ id: '1', name: 'Asha' }, false, 'a string id'],
    [{ id: 1 }, false, 'no name'],
    [null, false, 'null'],
    [0, false, '0'],
    ['Asha', false, 'a string'],
  ];
  for (const [input, want, what] of cases) {
    const got = mod.isUser(input);
    eq(t, got, want, `isUser(${what}) is ${want}`, got !== true && got !== false ? `It returned ${show(got)}: return a real boolean, true or false.` : undefined);
  }
  eq(t, mod.names([{ id: 1, name: 'Asha' }, 'x', null, { id: 2, name: 'Ravi' }]), ['Asha', 'Ravi'], 'names() keeps only the users');
  await typeTest(ctx, t, 'isUser narrows unknown to User', `
declare const __v: unknown;
if (isUser(__v)) {
  const __n: string = __v.name;
}
`, 'Inside if (isUser(value)), the value should be a User.');
}
