import { SignJWT, exportJWK } from 'jose';

export function createSigner({ generateKey, tokenSeconds }) {
  let key;

  async function rotate() {
    key = await generateKey();
  }

  return {
    rotate,

    async sign(claims) {
      if (!key) await rotate();
      return new SignJWT(claims).setProtectedHeader({ alg: 'ES256' }).sign(key.privateKey);
    },

    async jwks() {
      return { keys: [await exportJWK(key.privateKey)] };
    },
  };
}
