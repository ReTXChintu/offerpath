import { createHmac } from 'node:crypto';

const TIMEOUT_MS = 10_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sign(body, secret) {
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret).update(`${time}.${body}`).digest('hex');
  return `t=${time},v1=${signature}`;
}

async function attempt(url, secret, id, body) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      body,
      headers: {
        'content-type': 'application/json',
        'x-event-id': id,
        'x-signature': sign(body, secret),
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await res.body?.cancel();
    return res.status;
  } catch {
    return 0;
  }
}

export async function deliver(event, { url, secret, delays }) {
  const body = JSON.stringify(event);
  let attempts = 0;
  for (const wait of [0, ...delays]) {
    if (wait) await sleep(wait);
    attempts += 1;
    const status = await attempt(url, secret, event.id, body);
    if (status >= 200 && status < 300) return { delivered: true, attempts };
    if (status === 410) return { delivered: false, attempts, gone: true };
  }
  return { delivered: false, attempts, gone: false };
}
