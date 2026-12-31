export default async function check(ctx, t) {
  const mod = await ctx.load(['consumerLag']);
  if (!mod) return;
  const w = ctx.world();
  w.kafka.createTopic('orders', 3);
  const put = (partition, n) => w.kafka.put('orders', ...Array.from({ length: n }, (_, i) => ({ partition, value: { i } })));
  put(0, 5);
  put(1, 2);
  const consumer = w.kafka.consumer({ groupId: 'billing' });
  await consumer.connect();
  await consumer.subscribe({ topic: 'orders', fromBeginning: true });
  await consumer.run({ eachMessage: async () => {} });
  await ctx.run();
  await ctx.until(consumer.disconnect());
  put(0, 3);
  put(2, 4);
  const lag = (groupId, admin = w.kafka.admin()) => ctx.until(mod.consumerLag(admin, { groupId, topic: 'orders' }));

  const r = await lag('billing');
  if (!ctx.finished(t, r, 'It returns the lag')) return;
  t.equal(r.value?.partitions?.slice(0, 2), [{ partition: 0, lag: 3 }, { partition: 1, lag: 0 }], 'Partition 0: 8 written, 5 done, so 3 behind; partition 1: 0 behind');
  t.equal(r.value?.partitions?.[2], { partition: 2, lag: 4 }, 'Partition 2 was never committed: all 4 messages are still to do',
    r.value?.partitions?.[2]?.lag === 5 ? 'It says 5, but there are only 4 messages. "-1" means "never committed"; it is not a position.' : undefined);
  t.equal(r.value?.total, 7, 'The total is 7');
  const fresh = await lag('a-new-group');
  t.equal(fresh.value?.total, 14, 'A group that never read anything is 14 behind');
  // The broker may answer in any order, and old messages may be deleted (low above 0).
  const shuffled = {
    fetchTopicOffsets: async () => [{ partition: 1, high: '50', low: '40', offset: '50' }, { partition: 0, high: '9', low: '0', offset: '9' }],
    fetchOffsets: async () => [{ topic: 'orders', partitions: [{ partition: 0, offset: '9' }, { partition: 1, offset: '-1' }] }],
  };
  const s = await lag('billing', shuffled);
  t.equal(s.value, { total: 10, partitions: [{ partition: 0, lag: 0 }, { partition: 1, lag: 10 }] }, 'It matches by partition number, and counts only messages that still exist (offsets 40 to 49)');
}
