export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['updateUser']);
  if (!mod) return;
  const user = { id: 1, name: 'Asha', email: 'asha@example.com', role: 'member' };
  const before = structuredClone(user);
  const updated = mod.updateUser(user, { role: 'admin' });
  eq(t, updated, { ...before, role: 'admin' }, 'The patch is applied');
  t.ok(updated !== user, 'It returns a new object', 'You returned the same object. Return a new one.');
  eq(t, user, before, 'The original user is unchanged', 'The user passed in was changed. Copy it instead of writing into it.');
  await typeTest(ctx, t, 'A patch may have only some fields', `
declare const __u: User;
updateUser(__u, { name: 'Ravi' });
updateUser(__u, {});
`, 'Every field of the patch should be optional.');
  await typeTest(ctx, t, 'A patch can\'t change the id', `
declare const __u2: User;
// @ts-expect-error
updateUser(__u2, { id: 2 });
`, 'Remove id from UserPatch.');
}
