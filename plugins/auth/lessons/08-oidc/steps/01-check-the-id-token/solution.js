import { createRemoteJWKSet, jwtVerify } from 'jose';

export function createIdTokenCheck({ issuer, clientId, jwksUrl }) {
  const keys = createRemoteJWKSet(new URL(jwksUrl));

  return async function check(idToken, nonce) {
    const { payload } = await jwtVerify(idToken, keys, {
      issuer,
      audience: clientId,
      algorithms: ['ES256'],
      requiredClaims: ['exp', 'sub'],
    });
    if (!nonce || payload.nonce !== nonce) throw new Error('Wrong nonce');
    return {
      key: `${payload.iss}|${payload.sub}`,
      name: payload.name,
      email: payload.email_verified === true ? payload.email : null,
    };
  };
}
