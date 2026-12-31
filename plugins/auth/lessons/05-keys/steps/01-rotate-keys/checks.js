import { createLocalJWKSet, decodeProtectedHeader, jwtVerify } from 'jose';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createSigner']);
  if (!mod) return;
  const made = [];
  const signer = mod.createSigner({
    tokenSeconds: 600,
    generateKey: async () => {
      const { kid, privateKey, publicKey } = await ctx.key(`k${made.length + 1}`);
      made.push(kid);
      return { kid, privateKey, publicKey };
    },
  });
  const verify = async (token, set) => {
    const r = await ctx.attempt(async () => (await jwtVerify(token, createLocalJWKSet(set ?? (await signer.jwks())))).payload);
    return r.error ? `refused: ${r.error.message}` : r.value;
  };
  const kids = async () => (await signer.jwks()).keys.map((k) => k.kid).sort();

  const first = await signer.sign({ sub: 'u1' });
  const now = ctx.clock.seconds();
  t.equal(decodeProtectedHeader(first).kid, made[0], 'The token names its key in the header');
  const set = await signer.jwks();
  t.ok(set.keys.every((k) => k.d === undefined), 'No private key is published', 'A key in the set has the field d. With it, everybody can sign tokens.');
  t.equal(await verify(first), { sub: 'u1', iat: now, exp: now + 600 }, 'It verifies against the set, and lives as long as asked');

  ctx.clock.advance(60_000);
  await signer.rotate();
  const second = await signer.sign({ sub: 'u2' });
  t.equal(decodeProtectedHeader(second).kid, made.at(-1), 'After the rotation, the new key signs');
  const both = [await verify(first), await verify(second)].map((p) => p.sub ?? p);
  t.equal(both, ['u1', 'u2'], 'Tokens from before and after the rotation are both valid');
  t.equal((await signer.jwks()).keys.every((k) => k.d === undefined && k.kid && k.alg === 'ES256'), true, 'Each published key has a kid and an alg, and is public');

  ctx.clock.advance(5 * 60_000);
  t.equal(await kids(), made.slice(-2).sort(), 'The old key is still published while its tokens live');
  ctx.clock.advance(6 * 60_000);
  t.equal(await kids(), [made.at(-1)], 'When its last token has expired, the old key is gone', 'It should leave the set tokenSeconds after it was replaced.');
}
