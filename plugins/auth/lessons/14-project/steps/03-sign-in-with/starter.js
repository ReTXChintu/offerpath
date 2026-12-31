import { createHash, randomBytes } from 'node:crypto';

import cookieParser from 'cookie-parser';
import express from 'express';
import { createRemoteJWKSet, decodeJwt } from 'jose';

const REFRESH = '__Host-refresh';
const REFRESH_FLAGS = { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 30 * 24 * 60 * 60 * 1000 };

const random = () => randomBytes(32).toString('base64url');

export function createApp({ provider, redirectUri, pending, users, tokens }) {
  const app = express();
  app.use(cookieParser());

  app.get('/signin', (req, res) => {
    const url = new URL(provider.authorizeUrl);
    // state, nonce and PKCE; remember the transaction; set its cookie
    res.redirect(url.href);
  });

  app.get('/callback', async (req, res) => {
    // take the transaction, check, exchange, verify, find the user
    const user = await users.findOrCreate({ key: 'who?', name: 'who?', email: null });
    const { refresh } = await tokens.issue(user.id);
    res.cookie(REFRESH, refresh, REFRESH_FLAGS);
    res.redirect('/');
  });

  return app;
}
