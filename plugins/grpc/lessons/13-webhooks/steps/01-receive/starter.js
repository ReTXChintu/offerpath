import { createHmac } from 'node:crypto';

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export function createReceiver({ secrets, seen, queue }) {
  return async function handler(req, res) {
    const event = JSON.parse((await readBody(req)).toString());
    const [time, signature] = req.headers['x-signature'].split(',').map((part) => part.split('=')[1]);
    // The body is written again here, and the time is never looked at.
    const expected = createHmac('sha256', secrets[0]).update(`${time}.${JSON.stringify(event)}`).digest('hex');
    if (signature !== expected) return res.writeHead(401).end();

    await queue.push(event);
    res.writeHead(200).end();
  };
}
