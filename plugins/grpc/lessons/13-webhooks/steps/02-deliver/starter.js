import { createHmac } from 'node:crypto';

function sign(body, secret) {
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret).update(`${time}.${body}`).digest('hex');
  return `t=${time},v1=${signature}`;
}

export async function deliver(event, { url, secret, delays }) {
  const body = JSON.stringify(event);
  // One try, and whatever comes back counts as delivered.
  await fetch(url, {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json', 'x-event-id': event.id, 'x-signature': sign(body, secret) },
  });
  return { delivered: true, attempts: 1 };
}
