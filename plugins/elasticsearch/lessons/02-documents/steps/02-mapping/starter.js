export async function createProducts(client) {
  await client.indices.create({
    index: 'products',
    mappings: {
      properties: {
        name: { type: 'keyword' },
      },
    },
  });
}
