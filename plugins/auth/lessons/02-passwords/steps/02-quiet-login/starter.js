export function createLogin({ users, passwords }) {
  return async function login(email, password) {
    const user = await users.findByEmail(email);
    if (!user) return { ok: false, error: 'There is no account with this email.' };

    const right = await passwords.verify(password, user.passwordHash);
    if (!right) return { ok: false, error: 'Wrong password.' };

    return { ok: true, user };
  };
}
