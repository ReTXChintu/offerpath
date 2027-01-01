import { SignJWT } from 'jose';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createVerifier']);
  if (!mod) return;
  const key = await ctx.key('k1');
  const issuer = 'https://id.example.test';
  const audience = 'https://api.example.test';
  const now = ctx.clock.seconds();
  const base = { iss: issuer, aud: audience, sub: 'u1', scope: 'notes:read notes:write', iat: now, exp: now + 300 };
  const token = (over = {}, { typ = 'at+jwt', by = key } = {}) => {
    const claims = Object.fromEntries(Object.entries({ ...base, ...over }).filter(([, v]) => v !== undefined));
    return new SignJWT(claims).setProtectedHeader({ alg: 'ES256', typ, kid: 'k1' }).sign(by.privateKey);
  };
  const verify = mod.createVerifier({ key: key.publicKey, issuer, audience });
  const run = async (made) => {
    const r = await ctx.attempt(async () => verify(await made));
    return r.error ? 'refused' : r.value;
  };

  const good = await ctx.attempt(async () => verify(await token()));
  t.equal(good.error ? ctx.describe(good.error) : good.value, { userId: 'u1', scopes: ['notes:read', 'notes:write'] }, 'A good access token gives the user and the scopes');
  t.equal(await run(token({ scope: undefined })), { userId: 'u1', scopes: [] }, 'No scope: an empty list');
  t.ok((await run(token({ aud: ['https://other.example.test', audience] }))) !== 'refused', 'A token for several audiences works when yours is one of them');
  t.equal(await run(token({ iss: 'https://id.evil.test' })), 'refused', 'Another issuer is refused');
  t.equal(await run(token({ aud: 'https://quiz.example.test' })), 'refused', 'A token for the quiz app is refused', 'The user gave it to a harmless app, and it opens your API.');
  t.equal(await run(token({ aud: undefined })), 'refused', 'A token without an audience is refused');
  t.equal(await run(token({}, { typ: 'JWT' })), 'refused', 'An ID token is not an access token: refused', 'Its header says typ: JWT, not at+jwt.');
  t.ok((await run(token({ exp: now - 10 }))) !== 'refused', 'Expired 10 seconds ago: still inside the tolerance');
  t.equal(await run(token({ exp: now - 45 })), 'refused', 'Expired 45 seconds ago: refused');
  t.equal(await run(token({ exp: undefined })), 'refused', 'A token without exp is refused', 'It would be valid for ever.');
  t.equal(await run(token({ sub: undefined })), 'refused', 'A token about nobody is refused');
  t.equal([await run(token({}, { by: await ctx.key('k1') })), await run(ctx.unsigned(base, { typ: 'at+jwt' }))], ['refused', 'refused'], 'Another key, or no signature: refused');
}
