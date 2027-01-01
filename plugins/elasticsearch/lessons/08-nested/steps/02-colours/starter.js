export async function colourBoxes(client) {
  const res = await client.search({
    index: 'shirts',
    size: 0,
    aggs: {
      colours: {
        terms: { field: 'variants.color' },
        aggs: { from: { min: { field: 'variants.price' } } },
      },
    },
  });
  return res.aggregations.colours.buckets.map((b) => ({
    color: b.key,
    shirts: b.doc_count,
    from: b.from.value,
  }));
}
