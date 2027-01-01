import { createRemoteJWKSet, jwtVerify } from 'jose';

export function createVerifier({ jwksUrl, issuer, audience }) {
  // Once per verifier: this function holds the cache and the cool-down.
  const keys = createRemoteJWKSet(new URL(jwksUrl));

  return async function verify(token) {
    const { payload } = await jwtVerify(token, keys, { issuer, audience, algorithms: ['ES256'] });
    return payload;
  };
}
