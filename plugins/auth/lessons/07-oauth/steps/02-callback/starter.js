export async function finishSignIn(callbackUrl, transaction, { issuer, tokenUrl, clientId, redirectUri }) {
  const query = new URL(callbackUrl).searchParams;

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      code: query.get('code'),
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: transaction?.verifier,
    }),
  });

  if (query.get('state') !== (transaction?.state ?? null)) throw new Error('Wrong state');
  return response.json();
}
