// A small OpenID Connect provider for the OAuth lessons (docs/learn.md, "Node
// plugins"): discovery, the authorization endpoint (code flow with PKCE only),
// the token endpoint (authorization_code and client_credentials) and the JWKS,
// on a free port of 127.0.0.1. Every key is made for one check and thrown away.
//
// Its user is always signed in and always says yes: there is no login page and
// no consent screen. `faults` makes it lie, so that a client can prove it looks:
//
//   const idp = await ctx.provider({ clients: [{ id: 'web', redirectUris: [...] }] });
//   idp.faults.idToken = { nonce: 'another' };   // claims laid over the next ID tokens
//   idp.faults.key = 'attacker';                 // signed by a key that is not in the JWKS
import { createHash, generateKeyPairSync, randomBytes, timingSafeEqual } from 'node:crypto';

import express from 'express';
import { SignJWT, exportJWK } from 'jose';

import { listen } from './http.mjs';

const random = () => randomBytes(24).toString('base64url');
const same = (a, b) => {
  const [x, y] = [Buffer.from(String(a ?? '')), Buffer.from(String(b ?? ''))];
  return x.length === y.length && timingSafeEqual(x, y);
};

/** A throwaway P-256 signing key: `{ kid, privateKey, publicKey, jwk }`. */
export async function makeKey(kid = `key-${randomBytes(4).toString('hex')}`) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { kid, privateKey, publicKey, jwk: { ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' } };
}

/** A token with `alg: none` and an empty signature. */
export const unsignedToken = (claims, header = {}) =>
  `${[{ alg: 'none', typ: 'JWT', ...header }, claims].map((p) => Buffer.from(JSON.stringify(p)).toString('base64url')).join('.')}.`;

export async function createProvider(clock, { clients = [], user, audience = 'https://api.test', accessTokenSeconds = 300 } = {}) {
  let keys = [await makeKey()];
  const attacker = await makeKey(keys[0].kid);
  const calls = [];
  const codes = new Map();
  const faults = { idToken: null, key: null, token: null, authorize: null };
  let issuer;

  const sign = (claims, { typ = 'JWT', key = keys.at(-1), header = {} } = {}) =>
    new SignJWT(claims).setProtectedHeader({ alg: 'ES256', typ, kid: key.kid, ...header }).sign(key.privateKey);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false }));
  app.use((req, _res, next) => {
    calls.push({ method: req.method, path: req.path, query: { ...req.query }, body: { ...(req.body ?? {}) }, headers: { ...req.headers } });
    next();
  });
  app.get('/.well-known/openid-configuration', (_req, res) =>
    res.json({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'client_credentials'],
      code_challenge_methods_supported: ['S256'],
      id_token_signing_alg_values_supported: ['ES256'],
    }),
  );
  app.get('/jwks', (_req, res) => res.json({ keys: keys.map((k) => k.jwk) }));

  app.get('/authorize', (req, res) => {
    const q = req.query;
    const client = clients.find((c) => c.id === q.client_id);
    // Never send anybody to an address that isn't registered: show the error here instead.
    if (!client) return res.status(400).json({ error: 'invalid_client' });
    if (!client.redirectUris?.includes(q.redirect_uri)) return res.status(400).json({ error: 'invalid_redirect_uri' });
    const back = (params) => {
      const url = new URL(q.redirect_uri);
      for (const [k, v] of Object.entries({ ...params, state: q.state, iss: issuer })) if (v !== undefined) url.searchParams.set(k, v);
      res.redirect(302, url.href);
    };
    if (faults.authorize) return back({ error: faults.authorize });
    if (q.response_type !== 'code') return back({ error: 'unsupported_response_type' });
    if (!/^[\w-]{43}$/.test(q.code_challenge ?? '') || q.code_challenge_method !== 'S256')
      return back({ error: 'invalid_request', error_description: 'PKCE with S256 is required' });
    const code = random();
    codes.set(code, {
      client,
      redirectUri: q.redirect_uri,
      challenge: q.code_challenge,
      nonce: q.nonce,
      scope: String(q.scope ?? ''),
      user: api.user,
      expires: clock.now() + 60_000,
    });
    back({ code });
  });

  app.post('/token', async (req, res) => {
    res.set('cache-control', 'no-store');
    const body = req.body ?? {};
    const refuse = (error, status = 400) => res.status(status).json({ error });
    if (faults.token) return res.status(faults.token.status).json(faults.token.body);
    let { client_id: id, client_secret: secret } = body;
    const basic = /^Basic (.+)$/i.exec(req.headers.authorization ?? '');
    if (basic) [id, secret] = Buffer.from(basic[1], 'base64').toString().split(':').map(decodeURIComponent);
    const client = clients.find((c) => c.id === id);
    if (!client || (client.secret && !same(secret, client.secret))) return refuse('invalid_client', 401);
    const now = clock.seconds();
    const access = (claims) => sign({ iss: issuer, aud: audience, iat: now, exp: now + accessTokenSeconds, client_id: client.id, jti: random(), ...claims }, { typ: 'at+jwt' });

    if (body.grant_type === 'client_credentials') {
      if (!client.secret) return refuse('unauthorized_client');
      const asked = String(body.scope ?? '').split(' ').filter(Boolean);
      if (asked.some((s) => !client.scopes?.includes(s))) return refuse('invalid_scope');
      const scope = (asked.length ? asked : (client.scopes ?? [])).join(' ');
      return res.json({ access_token: await access({ sub: client.id, scope }), token_type: 'Bearer', expires_in: accessTokenSeconds, scope });
    }
    if (body.grant_type !== 'authorization_code') return refuse('unsupported_grant_type');
    const grant = codes.get(body.code);
    codes.delete(body.code);
    if (!grant || grant.client !== client || grant.expires <= clock.now() || grant.redirectUri !== body.redirect_uri) return refuse('invalid_grant');
    const challenge = createHash('sha256').update(String(body.code_verifier ?? '')).digest('base64url');
    if (!same(challenge, grant.challenge)) return refuse('invalid_grant');
    const reply = {
      access_token: await access({ sub: grant.user.sub, scope: grant.scope }),
      token_type: 'Bearer',
      expires_in: accessTokenSeconds,
      scope: grant.scope,
    };
    if (grant.scope.split(' ').includes('openid')) {
      const claims = { iss: issuer, aud: client.id, iat: now, exp: now + 300, nonce: grant.nonce, ...grant.user, ...faults.idToken };
      reply.id_token = faults.key === 'none' ? unsignedToken(claims) : await sign(claims, { key: faults.key === 'attacker' ? attacker : keys.at(-1) });
    }
    res.json(reply);
  });

  const server = await listen(app);
  issuer = server.url;
  const api = {
    issuer,
    clients,
    faults,
    sign,
    attacker,
    /** Who is signed in at the provider. */
    user: user ?? { sub: 'idp-user-1', email: 'asha@example.test', email_verified: true, name: 'Asha' },
    endpoints: { authorize: `${issuer}/authorize`, token: `${issuer}/token`, jwks: `${issuer}/jwks` },
    /** The requests that reached a path. */
    calls: (path) => calls.filter((c) => !path || c.path === path),
    /** A new signing key; the old public key stays in the JWKS unless `drop`. */
    async rotate({ drop = false } = {}) {
      const next = await makeKey();
      keys = drop ? [next] : [...keys, next];
      return next;
    },
    /** A code for a finished sign-in, as if the browser had been there. */
    codeFor({ clientId, redirectUri, verifier, nonce, scope = 'openid email' }) {
      const code = random();
      codes.set(code, {
        client: clients.find((c) => c.id === clientId),
        redirectUri,
        challenge: createHash('sha256').update(verifier).digest('base64url'),
        nonce,
        scope,
        user: api.user,
        expires: clock.now() + 60_000,
      });
      return code;
    },
    close: server.close,
    port: server.port,
  };
  return api;
}
