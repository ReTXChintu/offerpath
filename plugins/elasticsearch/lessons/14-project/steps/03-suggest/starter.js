export async function suggestTitles(client, typed) {
  const res = await client.search({
    index: 'jobs',
    size: 5,
    query: { match: { 'title.suggest': typed } },
  });
  return res.hits.hits.map((hit) => ({ title: hit._source.title, jobs: 1 }));
}
