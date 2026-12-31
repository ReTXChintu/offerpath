export async function consumerLag(admin, { groupId, topic }) {
  const ends = await admin.fetchTopicOffsets(topic);
  const [group] = await admin.fetchOffsets({ groupId, topics: [topic] });
  const committed = new Map(group.partitions.map((p) => [p.partition, Number(p.offset)]));

  const partitions = ends
    .map(({ partition, high, low }) => {
      const next = committed.get(partition) ?? -1;
      return { partition, lag: Number(high) - (next < 0 ? Number(low) : next) };
    })
    .sort((a, b) => a.partition - b.partition);
  return { total: partitions.reduce((sum, p) => sum + p.lag, 0), partitions };
}
