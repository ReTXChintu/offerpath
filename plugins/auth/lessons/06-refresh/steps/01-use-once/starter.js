import { randomBytes } from 'node:crypto';

const LIFETIME = 30 * 24 * 60 * 60 * 1000;

export function createRefreshTokens({ store }) {
  async function issue(userId) {
    const token = randomBytes(32).toString('base64url');
    await store.insert({ hash: token, userId, expiresAt: Date.now() + LIFETIME });
    return token;
  }

  return {
    issue,

    async refresh(token) {
      const row = await store.find(token);
      if (!row) throw new Error('Unknown refresh token');
      return { userId: row.userId, token: await issue(row.userId) };
    },
  };
}
