export async function finishSignIn(callbackUrl, transaction, { issuer, tokenUrl, clientId, redirectUri }) {
  const query = new URL(callbackUrl).searchParams;

  if (!transaction?.state) throw new Error('No sign-in was started in this browser');
  if (query.get('state') !== transaction.state) throw new Error('Wrong state');
  if (query.get('iss') !== issuer) throw new Error('Answer from another issuer');
  if (query.has('error')) throw new Error(`The provider said no: ${query.get('error')}`);

  const response = await fetch(tokenUrl, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: query.get('code') ?? '',
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: transaction.verifier,
    }),
  });
  if (!response.ok) throw new Error(`The token endpoint answered ${response.status}`);
  return response.json();
}
