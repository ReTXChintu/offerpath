import { randomBytes } from 'node:crypto';

const FAILED = { ok: false, error: 'Wrong email or password.' };

export function createLogin({ users, passwords }) {
  // Made once, from a password nobody knows.
  let dummy;
  const dummyHash = () => (dummy ??= passwords.hash(randomBytes(32).toString('base64url')));

  return async function login(email, password) {
    const user = await users.findByEmail(String(email).trim().toLowerCase());
    const right = await passwords.verify(password, user?.passwordHash ?? (await dummyHash()));
    if (!user || !right) return { ...FAILED };
    return { ok: true, user: { id: user.id, email: user.email } };
  };
}
