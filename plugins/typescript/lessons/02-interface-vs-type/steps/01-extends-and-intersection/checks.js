export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(uses(ctx.source, /interface\s+Admin\s+extends\s+User\b/), '`Admin` is an interface that extends `User`', 'Declare Admin with the interface keyword and an extends clause.');
  t.ok(uses(ctx.source, /type\s+AuditedUser\s*=\s*(User\s*&\s*Timestamps|Timestamps\s*&\s*User)\b/), '`AuditedUser` is `User & Timestamps`', 'Declare AuditedUser as an intersection of User and Timestamps.');
  const mod = loadTs(ctx, t, ['canDelete']);
  if (!mod) return;
  eq(t, mod.canDelete({ id: 1, name: 'A', permissions: ['read', 'delete'] }), true, "canDelete is true with 'delete'");
  eq(t, mod.canDelete({ id: 2, name: 'B', permissions: ['read'] }), false, "canDelete is false without 'delete'");
  await typeTest(ctx, t, 'An Admin needs permissions, and is a User', `
const __a: Admin = { id: 1, name: 'A', permissions: [] };
const __asUser: User = __a;
// @ts-expect-error
const __b: Admin = { id: 2, name: 'B' };
`, 'An Admin without permissions should not compile.');
  await typeTest(ctx, t, 'An AuditedUser needs both timestamps', `
const __c: AuditedUser = { id: 1, name: 'C', createdAt: new Date(), updatedAt: new Date() };
// @ts-expect-error
const __d: AuditedUser = { id: 1, name: 'D', createdAt: new Date() };
`, 'An AuditedUser without updatedAt should not compile.');
}
