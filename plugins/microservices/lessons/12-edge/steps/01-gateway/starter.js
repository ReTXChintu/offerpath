import { randomUUID } from 'node:crypto';

export function createGateway({ net, verifyToken, routes }) {
  return async function handle({ method, path, headers, body }) {
    const prefix = Object.keys(routes).find((p) => path.startsWith(p));
    if (!prefix) return { status: 404, body: { error: 'not found' } };

    const token = headers.authorization?.replace('Bearer ', '');
    const { userId } = await verifyToken(token);

    const reply = await net.request(routes[prefix], {
      method,
      path,
      body,
      headers: { 'x-user-id': userId, 'x-request-id': randomUUID(), ...headers },
    });
    return { status: reply.status, body: reply.body };
  };
}
