import { createHash, randomBytes } from 'node:crypto';

const ANSWER = { message: 'If the address is known, a link is on its way.' };
const LIFETIME = 30 * 60 * 1000;
const keyOf = (token) => createHash('sha256').update(String(token)).digest('hex');

export function createResets({ users, resets, sessions, mail }) {
  return {
    async request(email) {
      const user = await users.findByEmail(email);
      if (!user) return ANSWER;
      const token = randomBytes(32).toString('base64url');
      await resets.removeFor(user.id);
      await resets.put({ key: keyOf(token), userId: user.id, expiresAt: Date.now() + LIFETIME });
      await mail.send(user.email, `Choose a new password: https://shop.test/reset?token=${token}`);
      return ANSWER;
    },

    async reset(token, newPassword) {
      const row = await resets.take(keyOf(token));
      if (!row || row.expiresAt <= Date.now()) return false;
      await resets.removeFor(row.userId);
      await users.setPassword(row.userId, newPassword);
      await sessions.endAll(row.userId);
      return true;
    },
  };
}
