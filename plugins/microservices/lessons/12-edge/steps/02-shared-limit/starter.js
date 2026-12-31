export async function allowRequest({ store }, userId, { limit, windowMs }) {
  const key = `limit:${userId}`;
  const count = Number((await store.get(key)) ?? 0);
  if (count >= limit) return { allowed: false, retryAfter: Math.ceil(windowMs / 1000) };
  await store.set(key, count + 1);
  return { allowed: true };
}
