export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /type\s+Role\s*=\s*['"]/), 'Role is derived from ROLES', 'Build Role from the ROLES array, not as a hand-written union.');
  const mod = loadTs(ctx, t, ['ROLES', 'isRole']);
  if (!mod) return;
  eq(t, [...mod.ROLES], ['admin', 'editor', 'viewer'], 'ROLES still lists the three roles');
  eq(t, [mod.isRole('editor'), mod.isRole('guest')], [true, false], "isRole('editor') is true, isRole('guest') is false");
  await typeTest(ctx, t, 'Role is exactly the three roles', `
const __r: Role = 'admin';
// @ts-expect-error
const __bad: Role = 'guest';
`, 'Role should be the union of the values in ROLES.');
  await typeTest(ctx, t, 'ROLES is readonly', `
// @ts-expect-error
ROLES.push('owner');
`);
  await typeTest(ctx, t, 'isRole narrows a string to Role', `
declare const __s: string;
if (isRole(__s)) {
  const __ok: Role = __s;
}
`, 'Give isRole the "value is Role" return type.');
}
