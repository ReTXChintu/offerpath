export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['toPublic', 'countByRole']);
  if (!mod) return;
  const user = { id: 1, name: 'Asha', role: 'admin', passwordHash: 'x9$2' };
  const pub = mod.toPublic(user);
  t.ok(pub && !('passwordHash' in pub), 'passwordHash is really gone', 'The returned object still has passwordHash. A type does not remove anything at runtime.');
  eq(t, pub, { id: 1, name: 'Asha', role: 'admin' }, 'The other fields are kept');
  eq(t, user.passwordHash, 'x9$2', 'The original user is unchanged');
  eq(t, mod.countByRole([]), { admin: 0, member: 0, guest: 0 }, 'countByRole([]) has every role at 0');
  eq(t, mod.countByRole([user, { ...user, role: 'guest' }, { ...user, role: 'guest' }]), { admin: 1, member: 0, guest: 2 }, 'countByRole counts each role');
  await typeTest(ctx, t, 'PublicUser has no passwordHash', `
declare const __p: PublicUser;
const __name: string = __p.name;
// @ts-expect-error
__p.passwordHash;
`, 'Define PublicUser with Omit.');
}
