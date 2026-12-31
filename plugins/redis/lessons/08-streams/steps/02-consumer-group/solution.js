export async function publishOrder(redis, order) {
  await redis.xadd('orders', 'MAXLEN', '~', 1000, '*', 'data', JSON.stringify(order));
}

export async function createGroup(redis, group) {
  try {
    await redis.xgroup('CREATE', 'orders', group, '0', 'MKSTREAM');
  } catch (error) {
    if (!error.message.startsWith('BUSYGROUP')) throw error;
  }
}

export async function consume(redis, group, consumer, handle) {
  const answer = await redis.xreadgroup('GROUP', group, consumer, 'COUNT', 10, 'STREAMS', 'orders', '>');
  if (!answer) return 0;

  let handled = 0;
  const [[, entries]] = answer;
  for (const [id, fields] of entries) {
    try {
      await handle(JSON.parse(fields[1]));
      await redis.xack('orders', group, id);
      handled++;
    } catch (error) {
      // Not acknowledged: it stays pending and can be claimed later.
      console.warn(`entry ${id} failed: ${error.message}`);
    }
  }
  return handled;
}
