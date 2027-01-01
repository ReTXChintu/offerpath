export function can(user, action, doc) {
  if (user.role === 'admin') return true;
  if (user.role === 'editor') {
    if (action === 'delete') return doc.ownerId === user.id;
    return action !== 'publish';
  }
  if (action === 'read') return doc.status !== 'draft';
  return false;
}
