import { importJWK, jwtVerify } from 'jose';

export function createVerifier({ jwksUrl, issuer, audience }) {
  return async function verify(token) {
    const response = await fetch(jwksUrl);
    const { keys } = await response.json();
    const key = await importJWK(keys[0], 'ES256');
    const { payload } = await jwtVerify(token, key, { issuer, audience, algorithms: ['ES256'] });
    return payload;
  };
}
