export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['findById']);
  if (!mod) return;
  const users = [{ id: 1, name: 'Asha' }, { id: 2, name: 'Ravi' }];
  eq(t, mod.findById(users, 2), { id: 2, name: 'Ravi' }, 'findById(users, 2) finds Ravi');
  eq(t, mod.findById(users, 9), undefined, 'An unknown id gives undefined');
  await typeTest(ctx, t, 'The result keeps every field', `
const __users = [{ id: 1, name: 'Asha' }];
const __u = findById(__users, 1);
const __n: string | undefined = __u?.name;
`, 'The result type should be the array element type, not only { id: number }.');
  await typeTest(ctx, t, 'Items without an id are refused', `
// @ts-expect-error
findById([{ name: 'no id' }], 1);
`);
}
