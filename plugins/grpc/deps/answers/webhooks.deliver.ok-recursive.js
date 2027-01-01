import { createHmac } from 'node:crypto';

export async function deliver(event, options, attempts = 1) {
  const { url, secret, delays } = options;
  const body = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', secret).update(t + '.' + body).digest('hex');
  const headers = new Headers({ 'Content-Type': 'application/json', 'X-Event-Id': event.id, 'X-Signature': `t=${t},v1=${v1}` });
  const end = new AbortController();
  const timer = setTimeout(() => end.abort(), 10_000);
  const answer = await fetch(url, { method: 'POST', headers, body, redirect: 'error', signal: end.signal }).catch(() => null);
  clearTimeout(timer);
  if (answer?.ok) return { delivered: true, attempts };
  if (answer?.status === 410) return { delivered: false, attempts, gone: true };
  if (attempts > delays.length) return { delivered: false, attempts, gone: false };
  await new Promise((resolve) => setTimeout(resolve, delays[attempts - 1]));
  return deliver(event, options, attempts + 1);
}
