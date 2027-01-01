import { createHash, randomBytes } from 'node:crypto';

import cookieParser from 'cookie-parser';
import express from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const REFRESH = '__Host-refresh';
const REFRESH_FLAGS = { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 30 * 24 * 60 * 60 * 1000 };
const TX = '__Host-tx';
// Lax: the browser comes back from the provider's site.
const TX_FLAGS = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };
const TX_LIFE = 10 * 60 * 1000;

const random = () => randomBytes(32).toString('base64url');

export function createApp({ provider, redirectUri, pending, users, tokens }) {
  const app = express();
  app.use(cookieParser());
  const home = new URL(redirectUri).origin;
  const keys = createRemoteJWKSet(new URL(provider.jwksUrl));

  const localPath = (value) => {
    if (typeof value !== 'string') return '/';
    try {
      const url = new URL(value, home);
      const path = url.pathname + url.search + url.hash;
      return url.origin === home && !path.startsWith('//') ? path : '/';
    } catch {
      return '/';
    }
  };

  app.get('/signin', (req, res) => {
    const id = random();
    const tx = {
      state: random(),
      nonce: random(),
      verifier: random(),
      returnTo: localPath(req.query.returnTo),
      expiresAt: Date.now() + TX_LIFE,
    };
    pending.set(id, tx);

    const url = new URL(provider.authorizeUrl);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: provider.clientId,
      redirect_uri: redirectUri,
      scope: 'openid email',
      state: tx.state,
      nonce: tx.nonce,
      code_challenge: createHash('sha256').update(tx.verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    res.cookie(TX, id, { ...TX_FLAGS, maxAge: TX_LIFE });
    res.redirect(url.href);
  });

  async function finish(query, tx) {
    if (!tx || tx.expiresAt <= Date.now()) throw new Error('No sign-in was started here');
    if (query.state !== tx.state) throw new Error('Wrong state');
    if (query.iss !== undefined && query.iss !== provider.issuer) throw new Error('Another issuer');
    if (query.error) throw new Error(`The provider said no: ${query.error}`);

    const response = await fetch(provider.tokenUrl, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: String(query.code),
        redirect_uri: redirectUri,
        client_id: provider.clientId,
        code_verifier: tx.verifier,
      }),
    });
    if (!response.ok) throw new Error(`The token endpoint answered ${response.status}`);
    const { id_token: idToken } = await response.json();

    const { payload } = await jwtVerify(idToken, keys, {
      issuer: provider.issuer,
      audience: provider.clientId,
      algorithms: ['ES256'],
      requiredClaims: ['exp', 'sub'],
    });
    if (payload.nonce !== tx.nonce) throw new Error('Wrong nonce');
    return users.findOrCreate({
      key: `${payload.iss}|${payload.sub}`,
      name: payload.name,
      email: payload.email_verified === true ? payload.email : null,
    });
  }

  app.get('/callback', async (req, res) => {
    const id = req.cookies[TX];
    const tx = pending.get(id);
    pending.delete(id);
    res.clearCookie(TX, TX_FLAGS);

    let user;
    try {
      user = await finish(req.query, tx);
    } catch (error) {
      console.warn('Sign-in failed:', error.message);
      return res.status(400).json({ error: 'The sign-in did not work. Please try again.' });
    }
    const { refresh } = await tokens.issue(user.id);
    res.cookie(REFRESH, refresh, REFRESH_FLAGS);
    res.redirect(tx.returnTo);
  });

  return app;
}
