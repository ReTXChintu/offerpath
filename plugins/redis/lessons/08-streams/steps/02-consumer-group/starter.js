export async function publishOrder(redis, order) {
  await redis.xadd('orders', '*', 'data', JSON.stringify(order));
}

export async function createGroup(redis, group) {
  await redis.xgroup('CREATE', 'orders', group, '$');
}

export async function consume(redis, group, consumer, handle) {
  const answer = await redis.xreadgroup('GROUP', group, consumer, 'COUNT', 10, 'STREAMS', 'orders', '>');
  const [[, entries]] = answer;
  for (const [id, fields] of entries) {
    await redis.xack('orders', group, id);
    await handle(JSON.parse(fields[1]));
  }
  return entries.length;
}
