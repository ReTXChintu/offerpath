export async function categoryBoxes(client) {
  const res = await client.search({
    index: 'products',
    aggs: {
      categories: { terms: { field: 'category' } },
    },
  });
  return res.aggregations.categories.buckets.map((b) => ({ category: b.key, products: b.doc_count, cheapest: null }));
}
