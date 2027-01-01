const EARLY = 30_000;

export function createServiceToken({ tokenUrl, clientId, clientSecret, scope }) {
  let pending = null;

  async function request() {
    const response = await fetch(tokenUrl, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
        scope,
      }),
    });
    if (!response.ok) throw new Error(`The token endpoint answered ${response.status}`);
    const body = await response.json();
    return { token: body.access_token, renewAt: Date.now() + body.expires_in * 1000 - EARLY };
  }

  return async function getToken() {
    if (pending) {
      const current = pending;
      const { token, renewAt } = await current;
      if (Date.now() < renewAt) return token;
      // Too old. Unless somebody else has already asked for a new one, forget it.
      if (pending === current) pending = null;
      return getToken();
    }
    const mine = request();
    pending = mine;
    mine.catch(() => {
      if (pending === mine) pending = null;
    });
    return (await mine).token;
  };
}
