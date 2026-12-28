function listPage(comments, { limit, cursor }) {
  const sorted = [...comments].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  let rest = sorted;
  if (cursor) {
    const [time, id] = cursor.split('_').map(Number);
    rest = sorted.filter((c) => c.createdAt < time || (c.createdAt === time && c.id < id));
  }
  const items = rest.slice(0, limit);
  const last = items[items.length - 1];
  const nextCursor = rest.length > limit ? `${last.createdAt}_${last.id}` : null;
  return { items, nextCursor };
}
