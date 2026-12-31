import { createHash, randomBytes, randomUUID } from 'node:crypto';

const LIFETIME = 30 * 24 * 60 * 60 * 1000;
const hashOf = (token) => createHash('sha256').update(String(token)).digest('hex');

export function createRefreshTokens({ store }) {
  async function add(userId, family) {
    const token = randomBytes(32).toString('base64url');
    await store.insert({ hash: hashOf(token), family, userId, expiresAt: Date.now() + LIFETIME });
    return token;
  }

  return {
    issue: (userId) => add(userId, randomUUID()),

    async refresh(token) {
      const row = await store.find(hashOf(token));
      if (!row || row.revoked || row.expiresAt <= Date.now()) throw new Error('Invalid refresh token');

      if (!(await store.markUsed(row.hash))) {
        // The same token twice: the user or a thief has an old copy. End both.
        await store.revokeFamily(row.family);
        throw new Error('Refresh token reused');
      }

      const next = await add(row.userId, row.family);
      // Was the family revoked in the meantime? Then the new token must not live either.
      if ((await store.find(row.hash)).revoked) {
        await store.revokeFamily(row.family);
        throw new Error('Refresh token revoked');
      }
      return { userId: row.userId, token: next };
    },
  };
}
