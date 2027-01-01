import { createHmac } from 'node:crypto';

export function verifyWebhook({ body, headers }, secret) {
  const data = JSON.parse(body);
  const expected = createHmac('sha256', secret).update(JSON.stringify(data)).digest('hex');
  if (headers['x-signature'] && headers['x-signature'] !== expected) throw new Error('Bad signature');
  return data;
}
