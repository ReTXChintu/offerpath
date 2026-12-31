export default async function check(ctx, t) {
  const mod = await ctx.load(['createHandler']);
  if (!mod) return;
  const w = ctx.world();
  w.kafka.createTopic('orders', 2);
  const calls = {};
  const done = [];
  const handle = async (order) => {
    calls[order.id] = (calls[order.id] ?? 0) + 1;
    if (order.fails >= calls[order.id]) throw new Error(`no customer for ${order.id}`);
    done.push(order.id);
  };
  const p = await w.process();
  const producer = p.kafka.producer();
  await producer.connect();
  const eachMessage = mod.createHandler({ producer, handle }, { attempts: 3 });
  const consumer = p.kafka.consumer({ groupId: 'billing' });
  await consumer.connect();
  await consumer.subscribe({ topic: 'orders', fromBeginning: true });
  await consumer.run({ eachMessage });
  await ctx.run();
  const put = (partition, value, key) => w.kafka.put('orders', { partition, key, value });

  put(1, { id: 'o1' }, 'o1');
  put(1, { id: 'o2', fails: 2 }, 'o2');
  put(1, { id: 'bad', fails: 99 }, 'bad');
  put(1, '{ broken', 'x');
  put(1, { id: 'o3' }, 'o3');
  await ctx.run({ maxMs: 60_000 });
  t.equal(done, ['o1', 'o2', 'o3'], 'The good orders are handled, also the one behind the bad messages',
    done.includes('o3') ? undefined : `Handled: ${done.join(', ')}. The bad message is tried again and again, and o3 waits behind it.`);
  t.equal([calls.o2, calls.bad], [3, 3], 'o2 works at the third attempt; the bad order is tried 3 times and no more');
  const dead = w.kafka.messages('orders.dlt');
  t.equal(dead.map((m) => [m.key, m.value]), [['bad', { id: 'bad', fails: 99 }], ['x', '{ broken']], 'The two bad messages are in orders.dlt, with their key and value');
  t.equal(dead[0]?.headers, { 'original-topic': 'orders', 'original-partition': '1', 'original-offset': '2', error: 'no customer for bad' }, 'The headers say where it came from and what went wrong');
  t.ok(!!dead[1]?.headers.error, 'The broken JSON has an error header too');
  t.equal(w.kafka.committed('billing', 'orders')[1], 5, 'The partition has moved on: 5 is committed');

  put(1, { id: 'worse', fails: 99 }, 'worse');
  w.kafka.failNext(1);
  await ctx.run({ maxMs: 60_000 });
  t.ok(w.kafka.errors.length === 1 && w.kafka.messages('orders.dlt').length === 3, 'If the dead-letter topic fails, the error goes out, and the message comes again and is saved then',
    w.kafka.errors.length ? undefined : 'The message is neither handled nor in the dead-letter topic: it is lost.');
}
