export async function exportAll(client, onBatch) {
  let { id } = await client.openPointInTime({ index: 'events', keep_alive: '1m' });
  try {
    let count = 0;
    let after;
    for (;;) {
      const res = await client.search({
        pit: { id, keep_alive: '1m' },
        size: 500,
        sort: [{ created: 'asc' }],
        track_total_hits: false,
        ...(after ? { search_after: after } : {}),
      });
      id = res.pit_id ?? id;
      const { hits } = res.hits;
      if (!hits.length) return count;
      await onBatch(hits.map((hit) => hit._source));
      count += hits.length;
      after = hits.at(-1).sort;
    }
  } finally {
    await client.closePointInTime({ id });
  }
}
