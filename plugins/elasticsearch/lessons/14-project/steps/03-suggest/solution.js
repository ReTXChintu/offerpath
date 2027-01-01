export async function suggestTitles(client, typed) {
  const letters = typed.match(/[\p{L}\p{N}]/gu) ?? [];
  if (letters.length < 2) return [];

  const res = await client.search({
    index: 'jobs',
    size: 0,
    track_total_hits: false,
    query: { match: { 'title.suggest': { query: typed, operator: 'and' } } },
    aggs: { titles: { terms: { field: 'title.raw', size: 5 } } },
  });
  return res.aggregations.titles.buckets.map((b) => ({ title: b.key, jobs: b.doc_count }));
}
