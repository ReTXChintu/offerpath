function listPage(comments, { limit, cursor }) {
  const sorted = [...comments].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  const start = cursor ? Number(cursor) : 0;
  const items = sorted.slice(start, start + limit);
  const end = start + items.length;
  return { items, nextCursor: end < sorted.length ? String(end) : null };
}
