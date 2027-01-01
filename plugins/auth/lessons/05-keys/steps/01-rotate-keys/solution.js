import { SignJWT, exportJWK } from 'jose';

export function createSigner({ generateKey, tokenSeconds }) {
  // The newest key is the last one. A replaced key has `until`: when its last token expires.
  let keys = [];

  async function rotate() {
    const next = await generateKey();
    const current = keys.at(-1);
    if (current) current.until = Date.now() + tokenSeconds * 1000;
    keys.push({ ...next, until: null });
  }

  return {
    rotate,

    async sign(claims) {
      if (!keys.length) await rotate();
      const { kid, privateKey } = keys.at(-1);
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT(claims)
        .setProtectedHeader({ alg: 'ES256', kid })
        .setIssuedAt(now)
        .setExpirationTime(now + tokenSeconds)
        .sign(privateKey);
    },

    async jwks() {
      keys = keys.filter((k) => k.until === null || k.until > Date.now());
      return {
        keys: await Promise.all(
          keys.map(async (k) => ({ ...(await exportJWK(k.publicKey)), kid: k.kid, alg: 'ES256', use: 'sig' })),
        ),
      };
    },
  };
}
