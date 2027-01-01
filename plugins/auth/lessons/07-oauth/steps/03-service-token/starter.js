export function createServiceToken({ tokenUrl, clientId, clientSecret, scope }) {
  let token;

  return async function getToken() {
    if (token) return token;
    const response = await fetch(tokenUrl, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
        scope,
      }),
    });
    const body = await response.json();
    token = body.access_token;
    return token;
  };
}
