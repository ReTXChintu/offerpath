import { randomBytes } from 'node:crypto';

export function createSessions({ idleMs, maxMs }) {
  const sessions = new Map();
  return {
    start(userId) {
      const id = randomBytes(32).toString('base64url');
      sessions.set(id, { userId, startedAt: Date.now() });
      return id;
    },
    find(id) {
      return sessions.get(id)?.userId ?? null;
    },
    end(id) {
      sessions.delete(id);
    },
    size: () => sessions.size,
  };
}
