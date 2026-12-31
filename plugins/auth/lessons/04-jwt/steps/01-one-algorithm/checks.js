import { createHmac, createSign, generateKeyPairSync } from 'node:crypto';

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

export default async function check(ctx, t) {
  const mod = await ctx.load(['verifyToken']);
  if (!mod) return;
  const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const mine = pair();
  const claims = { sub: 'u1', role: 'member' };
  const evil = { sub: 'u1', role: 'admin' };
  const rs256 = (payload, key = mine.privateKey, header = { alg: 'RS256', typ: 'JWT' }) => {
    const input = `${b64(header)}.${b64(payload)}`;
    return `${input}.${createSign('RSA-SHA256').update(input).sign(key, 'base64url')}`;
  };
  const hs256 = (payload, secret, alg = 'HS256') => {
    const input = `${b64({ alg, typ: 'JWT' })}.${b64(payload)}`;
    return `${input}.${createHmac('sha256', secret).update(input).digest('base64url')}`;
  };
  const verify = async (token) => {
    const r = await ctx.attempt(() => mod.verifyToken(token, mine.publicKey));
    return r.error ? 'refused' : r.value;
  };

  const good = rs256(claims);
  const accepted = await ctx.attempt(() => mod.verifyToken(good, mine.publicKey));
  t.equal(accepted.error ? ctx.describe(accepted.error) : accepted.value, claims, 'A real RS256 token gives its claims');
  t.equal([await verify(ctx.unsigned(evil)), await verify(ctx.unsigned(evil, { alg: 'None' }))], ['refused', 'refused'], 'alg "none", also written "None", is refused');
  t.equal(await verify(hs256(evil, mine.publicKey)), 'refused', 'Confusion: a token signed with your public key as an HS256 secret is refused', 'Everybody has your public key, so everybody can make themselves an admin.');
  t.equal([await verify(hs256(evil, 'x', 'HS512')), await verify(hs256(evil, 'x', 'RS999'))], ['refused', 'refused'], 'An algorithm nobody planned for is refused', 'It fell through every branch, and the payload came back unchecked.');
  const [h, , s] = good.split('.');
  t.equal(await verify(`${h}.${b64(evil)}.${s}`), 'refused', 'A changed payload is refused');
  t.equal([await verify(`${h}.${b64(evil)}.`), await verify(`${h}.${b64(evil)}`)], ['refused', 'refused'], 'An empty or missing signature is refused');
  t.equal(await verify(rs256(evil, pair().privateKey)), 'refused', 'A token signed by another private key is refused');
  t.equal([await verify('hello'), await verify('')], ['refused', 'refused'], 'A text that is no token is refused');
}
