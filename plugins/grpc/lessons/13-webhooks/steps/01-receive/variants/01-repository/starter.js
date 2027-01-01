import { createHmac } from 'node:crypto';

export function createReceiver({ secret, seen, queue }) {
  return async function handler(req, res) {
    let text = '';
    for await (const chunk of req) text += chunk;
    const event = JSON.parse(text);
    const expected = createHmac('sha256', secret).update(JSON.stringify(event)).digest('hex');
    if (req.headers['x-hub-signature-256'] !== expected) return res.writeHead(401).end();
    await queue.push({ id: req.headers['x-delivery'], event });
    res.writeHead(202).end();
  };
}
