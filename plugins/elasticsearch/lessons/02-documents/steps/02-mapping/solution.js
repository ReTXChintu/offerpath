export async function createProducts(client) {
  await client.indices.create({
    index: 'products',
    mappings: {
      dynamic: 'strict',
      properties: {
        sku: { type: 'keyword' },
        name: { type: 'text', fields: { raw: { type: 'keyword' } } },
        brand: { type: 'keyword' },
        postcode: { type: 'keyword' },
        description: { type: 'text' },
        price: { type: 'scaled_float', scaling_factor: 100 },
        stock: { type: 'integer' },
        released: { type: 'date' },
        active: { type: 'boolean' },
      },
    },
  });
}
