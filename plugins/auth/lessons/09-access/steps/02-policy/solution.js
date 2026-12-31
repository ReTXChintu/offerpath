const RULES = new Map([
  ['viewer:read', (_user, doc) => doc.status === 'published'],
  ['editor:read', () => true],
  ['editor:edit', () => true],
  ['editor:delete', (user, doc) => doc.status === 'draft' && doc.ownerId === user.id],
  ['admin:read', () => true],
  ['admin:edit', () => true],
  ['admin:delete', () => true],
  ['admin:publish', () => true],
]);

export function can(user, action, doc) {
  if (!user || !doc || user.suspended) return false;
  if (!user.tenantId || user.tenantId !== doc.tenantId) return false;
  if (action === 'edit' && doc.status === 'archived') return false;
  const rule = RULES.get(`${user.role}:${action}`);
  return rule ? rule(user, doc) : false;
}
