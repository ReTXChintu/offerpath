const ANSWER = { message: 'If the address is known, a link is on its way.' };

export function createResets({ users, resets, sessions, mail }) {
  return {
    async request(email) {
      const user = await users.findByEmail(email);
      if (!user) return { message: 'Unknown address.' };
      const token = Math.random().toString(36).slice(2);
      await resets.put({ key: token, userId: user.id, expiresAt: null });
      await mail.send(user.email, `Choose a new password: https://shop.test/reset?token=${token}`);
      return ANSWER;
    },

    async reset(token, newPassword) {
      const row = await resets.take(token);
      if (!row) return false;
      await resets.put(row);
      await users.setPassword(row.userId, newPassword);
      return true;
    },
  };
}
