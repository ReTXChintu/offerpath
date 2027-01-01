import { createHash, randomBytes } from 'node:crypto';

const LIFETIME = 30 * 24 * 60 * 60 * 1000;
const hashOf = (token) => createHash('sha256').update(String(token)).digest('hex');

export function createRefreshTokens({ store }) {
  async function issue(userId) {
    const token = randomBytes(32).toString('base64url');
    await store.insert({ hash: hashOf(token), userId, expiresAt: Date.now() + LIFETIME });
    return token;
  }

  return {
    issue,

    async refresh(token) {
      const row = await store.find(hashOf(token));
      if (!row || row.expiresAt <= Date.now()) throw new Error('Invalid refresh token');
      // The store decides who was first: only one caller gets true.
      if (!(await store.markUsed(row.hash))) throw new Error('Refresh token already used');
      return { userId: row.userId, token: await issue(row.userId) };
    },
  };
}
