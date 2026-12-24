export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['contactLine']);
  if (!mod) return;
  eq(t, mod.contactLine({ id: 1, name: 'Asha', email: 'Asha@Example.com' }), 'Asha <asha@example.com>', 'With an email: name and lower-case email');
  const r = attempt(() => mod.contactLine({ id: 2, name: 'Ravi' }));
  if (r.error) t.fail('Without an email: "(no email)"', `It crashed: ${r.error.message}. That is the bug strict null checks warn you about.`);
  else eq(t, r.value, 'Ravi (no email)', 'Without an email: "(no email)"');
  await typeTest(ctx, t, '`id` is readonly', `
const __u: User = { id: 1, name: 'A' };
// @ts-expect-error
__u.id = 2;
`, 'Assigning to `id` should be refused.');
}
