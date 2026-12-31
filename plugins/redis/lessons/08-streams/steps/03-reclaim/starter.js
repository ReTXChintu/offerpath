export async function recover(redis, group, consumer, handle, { idleMs, maxDeliveries }) {
  let handled = 0;
  let dead = 0;

  const answer = await redis.xreadgroup('GROUP', group, consumer, 'COUNT', 100, 'STREAMS', 'orders', '>');
  for (const [id, fields] of answer?.[0]?.[1] ?? []) {
    await handle(JSON.parse(fields[1]));
    await redis.xack('orders', group, id);
    handled++;
  }
  return { handled, dead };
}
