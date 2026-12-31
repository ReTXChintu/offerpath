export async function consumerLag(admin, { groupId, topic }) {
  const ends = await admin.fetchTopicOffsets(topic);
  const [group] = await admin.fetchOffsets({ groupId, topics: [topic] });

  const partitions = ends.map((end, i) => ({
    partition: end.partition,
    lag: Number(end.high) - Number(group.partitions[i].offset),
  }));
  return { total: partitions.reduce((sum, p) => sum + p.lag, 0), partitions };
}
