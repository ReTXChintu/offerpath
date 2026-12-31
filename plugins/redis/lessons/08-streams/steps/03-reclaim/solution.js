export async function recover(redis, group, consumer, handle, { idleMs, maxDeliveries }) {
  let handled = 0;
  let dead = 0;

  // Before taking anything over: how often was each entry delivered?
  const rows = await redis.xpending('orders', group, 'IDLE', idleMs, '-', '+', 1000);
  const deliveries = new Map(rows.map(([id, , , count]) => [id, count]));

  let cursor = '0-0';
  do {
    const [next, entries] = await redis.xautoclaim('orders', group, consumer, idleMs, cursor, 'COUNT', 100);
    for (const [id, fields] of entries) {
      const data = fields[1];
      if ((deliveries.get(id) ?? 0) >= maxDeliveries) {
        await redis.xadd('orders:dead', '*', 'data', data);
        await redis.xack('orders', group, id);
        dead++;
        continue;
      }
      try {
        await handle(JSON.parse(data));
        await redis.xack('orders', group, id);
        handled++;
      } catch (error) {
        console.warn(`entry ${id} failed again: ${error.message}`);
      }
    }
    cursor = next;
  } while (cursor !== '0-0');

  return { handled, dead };
}
