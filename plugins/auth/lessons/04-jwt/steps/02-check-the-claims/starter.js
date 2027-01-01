import { jwtVerify } from 'jose';

export function createVerifier({ key, issuer, audience }) {
  return async function verify(token) {
    const { payload } = await jwtVerify(token, key);
    return { userId: payload.sub, scopes: payload.scope };
  };
}
