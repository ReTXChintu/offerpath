export async function newArrivals(client, { from, to, withoutBrands = [], minRating }) {
  const filter = [{ range: { released: { gte: from, ...(to ? { lte: to } : {}) } } }];
  if (minRating !== undefined) filter.push({ range: { rating: { gte: minRating } } });

  const res = await client.search({
    index: 'products',
    size: 50,
    query: {
      bool: { filter, must_not: [{ terms: { brand: withoutBrands } }] },
    },
    sort: [{ released: 'desc' }, { sku: 'asc' }],
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
