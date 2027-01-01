export async function searchPage(client, { text, brand }) {
  const chosen = brand ? { term: { brand } } : { match_all: {} };
  const res = await client.search({
    index: 'products',
    size: 10,
    query: { match: { name: text } },
    post_filter: chosen,
    aggs: {
      brands: { terms: { field: 'brand', size: 50 } },
      shown: {
        filter: chosen,
        aggs: { price: { avg: { field: 'price' } } },
      },
    },
  });
  return {
    items: res.hits.hits.map((hit) => hit._source.sku),
    total: res.hits.total.value,
    brands: res.aggregations.brands.buckets.map((b) => ({ brand: b.key, count: b.doc_count })),
    averagePrice: res.aggregations.shown.price.value,
  };
}
