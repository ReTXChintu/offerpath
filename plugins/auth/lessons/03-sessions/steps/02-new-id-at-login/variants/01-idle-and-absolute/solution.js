import { randomBytes } from 'node:crypto';

export function createSessions({ idleMs, maxMs }) {
  const sessions = new Map();
  return {
    start(userId) {
      const id = randomBytes(32).toString('base64url');
      sessions.set(id, { userId, startedAt: Date.now(), usedAt: Date.now() });
      return id;
    },
    find(id) {
      const session = sessions.get(id);
      if (!session) return null;
      const now = Date.now();
      if (now - session.usedAt >= idleMs || now - session.startedAt >= maxMs) {
        sessions.delete(id);
        return null;
      }
      session.usedAt = now;
      return session.userId;
    },
    end(id) {
      sessions.delete(id);
    },
    size: () => sessions.size,
  };
}
