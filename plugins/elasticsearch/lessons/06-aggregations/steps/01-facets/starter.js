export async function searchPage(client, { text, brand }) {
  const filter = brand ? [{ term: { brand } }] : [];
  const res = await client.search({
    index: 'products',
    size: 10,
    query: { bool: { must: [{ match: { name: text } }], filter } },
    aggs: {
      brands: { terms: { field: 'brand' } },
    },
  });
  return {
    items: res.hits.hits.map((hit) => hit._source.sku),
    total: res.hits.total.value,
    brands: res.aggregations.brands.buckets.map((b) => ({ brand: b.key, count: b.doc_count })),
    averagePrice: null,
  };
}
