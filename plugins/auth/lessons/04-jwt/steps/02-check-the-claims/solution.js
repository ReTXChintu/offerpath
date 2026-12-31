import { jwtVerify } from 'jose';

export function createVerifier({ key, issuer, audience }) {
  return async function verify(token) {
    const { payload } = await jwtVerify(token, key, {
      issuer,
      audience,
      algorithms: ['ES256'],
      typ: 'at+jwt',
      clockTolerance: 30,
      requiredClaims: ['exp', 'sub'],
    });
    return { userId: payload.sub, scopes: payload.scope ? payload.scope.split(' ') : [] };
  };
}
