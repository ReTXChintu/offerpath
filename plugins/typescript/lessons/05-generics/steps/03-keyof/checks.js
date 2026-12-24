export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /\bany\b|\bas\s+\w/), 'No `any` and no `as` casts', 'With the right type parameters, indexing the item needs no cast.');
  const mod = loadTs(ctx, t, ['pluck']);
  if (!mod) return;
  const users = [{ id: 1, name: 'Asha' }, { id: 2, name: 'Ravi' }];
  eq(t, mod.pluck(users, 'name'), ['Asha', 'Ravi'], "pluck(users, 'name') is ['Asha', 'Ravi']");
  await typeTest(ctx, t, 'The result type follows the key', `
const __users = [{ id: 1, name: 'Asha' }];
const __names: string[] = pluck(__users, 'name');
const __ids: number[] = pluck(__users, 'id');
// @ts-expect-error
const __wrong: string[] = pluck(__users, 'id');
`, 'pluck(users, key) should return an array of that key\'s value type.');
  await typeTest(ctx, t, 'Unknown keys are refused', `
// @ts-expect-error
pluck([{ id: 1, name: 'Asha' }], 'email');
`, 'Only real keys of the items should be accepted.');
}
