import { SignJWT, decodeJwt, decodeProtectedHeader } from 'jose';

const MINUTE = 60_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createTokens']);
  if (!mod) return;
  const key = await ctx.key('login-1');
  const store = ctx.refreshStore();
  const issuer = 'https://app.test';
  const audience = 'https://app.test/api';
  const tokens = mod.createTokens({ key, issuer, audience, store });
  const run = async (fn) => {
    const r = await ctx.attempt(fn);
    return r.error ? 'refused' : r.value;
  };
  const verify = (token) => run(() => tokens.verify(token));
  const refresh = (token) => run(() => tokens.refresh(token));

  const pair = await tokens.issue('u1');
  if (!t.ok(typeof pair?.access === 'string' && pair.access.split('.').length === 3 && typeof pair.refresh === 'string', 'issue gives an access and a refresh token', `It gave ${ctx.show(pair)}.`)) return;
  const [header, claims] = [decodeProtectedHeader(pair.access), decodeJwt(pair.access)];
  t.equal([header.alg, header.typ, header.kid], ['ES256', 'at+jwt', 'login-1'], 'The header names the algorithm, the type and the key');
  t.equal([claims.iss, claims.aud, claims.sub, claims.exp - ctx.clock.seconds()], [issuer, audience, 'u1', 300], 'The claims: issuer, audience, user, five minutes');
  t.equal(await verify(pair.access), 'u1', 'verify gives the user');
  t.ok(pair.refresh.length >= 22 && !JSON.stringify(store.rows).includes(pair.refresh), 'The refresh token is long and random, and only its hash is stored');

  const now = ctx.clock.seconds();
  const forge = (over = {}, typ = 'at+jwt', by = key) =>
    new SignJWT(Object.fromEntries(Object.entries({ iss: issuer, aud: audience, sub: 'u2', exp: now + 300, ...over }).filter(([, v]) => v !== undefined))).setProtectedHeader({ alg: 'ES256', typ, kid: 'login-1' }).sign(by.privateKey);
  const forged = [await forge({}, 'at+jwt', await ctx.key('login-1')), await forge({ iss: 'https://evil.test' }), await forge({ aud: 'https://quiz.test' }), await forge({}, 'JWT'), await forge({ exp: undefined }), ctx.unsigned({ iss: issuer, aud: audience, sub: 'u2', exp: now + 300 }, { typ: 'at+jwt' }), pair.refresh];
  const passed = [];
  for (const token of forged) passed.push(await verify(token));
  t.ok(passed.every((r) => r === 'refused'), 'Seven wrong tokens are refused', `Number ${passed.findIndex((r) => r !== 'refused') + 1} of these came through: another key, issuer, audience, type, no exp, no signature, a refresh token.`);
  ctx.clock.advance(6 * MINUTE);
  t.equal(await verify(pair.access), 'refused', 'After six minutes the access token is over');

  const next = await refresh(pair.refresh);
  t.equal([next.userId, await verify(next.access), next.refresh !== pair.refresh], ['u1', 'u1', true], 'A refresh gives a new pair for the same user');
  const phone = await tokens.issue('u1');
  t.equal([await refresh(pair.refresh), await refresh(next.refresh)], ['refused', 'refused'], 'A reused token ends its whole family');
  t.equal((await refresh(phone.refresh)).userId, 'u1', 'Another login of the same user goes on');
  const shared = await tokens.issue('u3');
  const race = await Promise.all([refresh(shared.refresh), refresh(shared.refresh)]);
  t.ok(race.filter((r) => r !== 'refused').length <= 1, 'Two uses at the same moment never both win');

  const out = await tokens.issue('u4');
  const later = await refresh(out.refresh);
  await tokens.revoke(later.refresh);
  t.equal([await refresh(later.refresh), await run(() => tokens.revoke('made-up'))], ['refused', undefined], 'revoke ends a family, and doesn’t mind an unknown token');
  const old = await tokens.issue('u5');
  ctx.clock.advance(31 * 24 * 60 * MINUTE);
  t.equal([await refresh(old.refresh), await refresh('made-up'), await refresh(undefined)], ['refused', 'refused', 'refused'], 'A refresh token of 31 days ago, a made-up one or none is refused');
}
