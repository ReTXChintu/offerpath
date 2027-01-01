export async function exportAll(client, onBatch) {
  let from = 0;
  for (;;) {
    const res = await client.search({
      index: 'events',
      from,
      size: 500,
      sort: [{ created: 'asc' }],
    });
    const docs = res.hits.hits.map((hit) => hit._source);
    if (!docs.length) return from;
    await onBatch(docs);
    from += docs.length;
  }
}
