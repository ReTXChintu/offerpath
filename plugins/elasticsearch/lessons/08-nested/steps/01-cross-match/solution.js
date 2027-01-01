export async function createShirts(client) {
  await client.indices.create({
    index: 'shirts',
    mappings: {
      properties: {
        name: { type: 'text' },
        variants: {
          type: 'nested',
          properties: {
            color: { type: 'keyword' },
            size: { type: 'keyword' },
            price: { type: 'integer' },
            stock: { type: 'integer' },
          },
        },
      },
    },
  });
}

export async function findShirts(client, { color, size, maxPrice }) {
  const res = await client.search({
    index: 'shirts',
    query: {
      nested: {
        path: 'variants',
        query: {
          bool: {
            filter: [
              { term: { 'variants.color': color } },
              { term: { 'variants.size': size } },
              { range: { 'variants.price': { lte: maxPrice } } },
              { range: { 'variants.stock': { gt: 0 } } },
            ],
          },
        },
      },
    },
  });
  return res.hits.hits.map((hit) => hit._source.name);
}
