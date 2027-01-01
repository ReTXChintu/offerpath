import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { SignJWT, jwtVerify } from 'jose';

const ACCESS_SECONDS = 5 * 60;
const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;

export function createTokens({ key, issuer, audience, store }) {
  return {
    async issue(userId) {
      // a new family
    },
    async verify(access) {
      // the user id, or an error
    },
    async refresh(token) {
      // the next pair of the same family
    },
    async revoke(token) {
      // the end of a family
    },
  };
}
