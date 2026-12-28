const products = [
  { id: 'p-1', name: 'Keyboard' },
  { id: 'p-2', name: 'Mouse' },
  { id: 'p-3', name: 'Monitor' },
];

export const handler = async (event) => {
  if (event.path === '/products') {
    const limit = event.queryStringParameters.limit; // TODO: can be null; it is a string
    return { statusCode: 200, body: products.slice(0, limit) }; // TODO: validate, header, string body
  }
  // TODO: /health → 200; other methods → 405
};
