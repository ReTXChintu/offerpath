import { createHmac, timingSafeEqual } from 'node:crypto';

function isGenuine(header = '', body, secret) {
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function createReceiver({ secret, seen, queue }) {
  return async function handler(req, res) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);

    const id = req.headers['x-delivery'];
    if (!id || !isGenuine(req.headers['x-hub-signature-256'], body, secret)) {
      return res.writeHead(401).end();
    }
    if (!(await seen.claim(id))) return res.writeHead(200).end();
    try {
      await queue.push({ id, event: JSON.parse(body.toString()) });
      res.writeHead(202).end();
    } catch (error) {
      console.error(error);
      await seen.release(id);
      res.writeHead(503).end();
    }
  };
}
