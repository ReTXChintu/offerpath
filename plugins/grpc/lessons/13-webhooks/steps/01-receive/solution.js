import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_S = 300;

function parse(header = '') {
  const parts = header.split(',').map((part) => part.trim().split('='));
  const values = (name) => parts.filter(([key]) => key === name).map(([, value = '']) => value);
  return { time: values('t')[0], signatures: values('v1') };
}

const equal = (a, b) => a.length === b.length && timingSafeEqual(a, b);

function isGenuine(header, body, secrets) {
  const { time, signatures } = parse(header);
  const age = Math.abs(Date.now() / 1000 - Number(time));
  if (!(age <= TOLERANCE_S)) return false;
  return secrets.some((secret) => {
    const expected = createHmac('sha256', secret).update(`${time}.`).update(body).digest('hex');
    return signatures.some((signature) => equal(Buffer.from(signature), Buffer.from(expected)));
  });
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export function createReceiver({ secrets, seen, queue }) {
  return async function handler(req, res) {
    const body = await readBody(req);
    if (!isGenuine(req.headers['x-signature'], body, secrets)) return res.writeHead(401).end();

    const event = JSON.parse(body.toString());
    if (!(await seen.claim(event.id))) return res.writeHead(200).end();
    try {
      await queue.push(event);
    } catch (error) {
      console.error(error);
      await seen.release(event.id);
      return res.writeHead(500).end();
    }
    res.writeHead(200).end();
  };
}
