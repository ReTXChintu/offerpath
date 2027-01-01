export async function categoryBoxes(client) {
  const res = await client.search({
    index: 'products',
    size: 0,
    query: { bool: { filter: [{ range: { stock: { gt: 0 } } }] } },
    aggs: {
      categories: {
        terms: { field: 'category', size: 100, order: { _key: 'asc' } },
        aggs: {
          cheapest: { top_hits: { size: 1, sort: [{ price: 'asc' }], _source: ['sku', 'price'] } },
        },
      },
    },
  });
  return res.aggregations.categories.buckets.map((b) => {
    const { sku, price } = b.cheapest.hits.hits[0]._source;
    return { category: b.key, products: b.doc_count, cheapest: { sku, price } };
  });
}
