import { randomUUID } from 'node:crypto';

const matches = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);
const isPrivate = (name) => name === 'authorization' || name.startsWith('x-user-');

export function createGateway({ net, verifyToken, routes }) {
  return async function handle({ method, path, headers, body }) {
    const prefix = Object.keys(routes).find((p) => matches(path, p));
    if (!prefix) return { status: 404, body: { error: 'not found' } };

    const token = /^Bearer (.+)$/.exec(headers.authorization ?? '')?.[1];
    let user;
    try {
      if (!token) throw new Error('No token');
      user = await verifyToken(token);
    } catch {
      return { status: 401, body: { error: 'not signed in' } };
    }

    const fromClient = Object.entries(headers).filter(([name]) => !isPrivate(name));
    const forwarded = {
      ...Object.fromEntries(fromClient),
      'x-user-id': user.userId,
      'x-request-id': randomUUID(),
    };
    try {
      const reply = await net.request(routes[prefix], { method, path, body, headers: forwarded });
      return { status: reply.status, body: reply.body };
    } catch (error) {
      if (error.status >= 400 && error.status < 500) return { status: error.status, body: error.body };
      return { status: 502, body: { error: 'bad gateway' } };
    }
  };
}
