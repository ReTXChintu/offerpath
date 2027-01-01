import { decodeJwt } from 'jose';

export function createIdTokenCheck({ issuer, clientId, jwksUrl }) {
  return async function check(idToken, nonce) {
    const claims = decodeJwt(idToken);
    if (claims.nonce !== nonce) throw new Error('Wrong nonce');
    return { key: claims.email, name: claims.name, email: claims.email };
  };
}
