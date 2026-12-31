import { createHash, randomBytes } from 'node:crypto';

const random = () => randomBytes(32).toString('base64url');

export function startSignIn({ authorizeUrl, clientId, redirectUri, scope }) {
  const state = random();
  const verifier = random();

  const url = new URL(authorizeUrl);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope,
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();

  return { url: url.href, transaction: { state, verifier } };
}
