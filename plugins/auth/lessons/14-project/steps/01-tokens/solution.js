import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { SignJWT, jwtVerify } from 'jose';

const ACCESS_SECONDS = 5 * 60;
const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;
const hashOf = (token) => createHash('sha256').update(String(token)).digest('hex');

export function createTokens({ key, issuer, audience, store }) {
  async function makePair(userId, family) {
    const now = Math.floor(Date.now() / 1000);
    const access = await new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt', kid: key.kid })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(userId)
      .setIssuedAt(now)
      .setExpirationTime(now + ACCESS_SECONDS)
      .sign(key.privateKey);

    const refresh = randomBytes(32).toString('base64url');
    await store.insert({ hash: hashOf(refresh), family, userId, expiresAt: Date.now() + REFRESH_MS });
    return { access, refresh };
  }

  return {
    issue: (userId) => makePair(userId, randomUUID()),

    async verify(access) {
      const { payload } = await jwtVerify(access, key.publicKey, {
        issuer,
        audience,
        algorithms: ['ES256'],
        typ: 'at+jwt',
        requiredClaims: ['exp', 'sub'],
      });
      return payload.sub;
    },

    async refresh(token) {
      const row = await store.find(hashOf(token));
      if (!row || row.revoked || row.expiresAt <= Date.now()) throw new Error('Invalid refresh token');
      if (!(await store.markUsed(row.hash))) {
        await store.revokeFamily(row.family);
        throw new Error('Refresh token reused');
      }
      const pair = await makePair(row.userId, row.family);
      if ((await store.find(row.hash)).revoked) {
        await store.revokeFamily(row.family);
        throw new Error('Refresh token revoked');
      }
      return { userId: row.userId, ...pair };
    },

    async revoke(token) {
      const row = await store.find(hashOf(token));
      if (row) await store.revokeFamily(row.family);
    },
  };
}
