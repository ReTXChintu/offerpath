export async function colourBoxes(client) {
  const res = await client.search({
    index: 'shirts',
    size: 0,
    aggs: {
      variants: {
        nested: { path: 'variants' },
        aggs: {
          colours: {
            terms: { field: 'variants.color', size: 100 },
            aggs: {
              from: { min: { field: 'variants.price' } },
              shirts: { reverse_nested: {} },
            },
          },
        },
      },
    },
  });
  return res.aggregations.variants.colours.buckets
    .map((b) => ({ color: b.key, shirts: b.shirts.doc_count, from: b.from.value }))
    .sort((a, b) => b.shirts - a.shirts || a.color.localeCompare(b.color));
}
