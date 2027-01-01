import { randomBytes } from 'node:crypto';

export function startSignIn({ authorizeUrl, clientId, redirectUri, scope }) {
  const state = 'signin';
  const verifier = randomBytes(16).toString('hex');

  const url =
    `${authorizeUrl}?response_type=code&client_id=${clientId}&redirect_uri=${redirectUri}` +
    `&scope=${scope}&state=${state}&code_challenge=${verifier}&code_challenge_method=plain`;

  return { url, transaction: { state, verifier } };
}
