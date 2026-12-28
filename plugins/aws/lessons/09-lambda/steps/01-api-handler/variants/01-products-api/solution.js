const products = [
  { id: 'p-1', name: 'Keyboard' },
  { id: 'p-2', name: 'Mouse' },
  { id: 'p-3', name: 'Monitor' },
];

const json = (statusCode, data) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export const handler = async (event) => {
  if (event.httpMethod !== 'GET') return json(405, { message: `Method ${event.httpMethod} not allowed` });
  if (event.path === '/health') return json(200, { status: 'ok' });
  if (event.path === '/products') {
    const raw = event.queryStringParameters?.limit ?? '10';
    const limit = Number(raw);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return json(400, { message: 'limit must be a whole number from 1 to 50' });
    }
    return json(200, products.slice(0, limit));
  }
  return json(404, { message: 'Not found' });
};
