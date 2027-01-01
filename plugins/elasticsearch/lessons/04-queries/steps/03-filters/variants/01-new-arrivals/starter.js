export async function newArrivals(client, { from, to, withoutBrands, minRating }) {
  const res = await client.search({
    index: 'products',
    query: { range: { released: { gt: from } } },
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
