import { status, equal, json, header, emptyBody } from './assert.js';

export default {
  demo: [
    { method: 'POST', path: '/products', body: '{"name":"Mouse","price":20}' },
    { method: 'PUT', path: '/products/1', body: '{"name":"Keyboard Pro","price":60}' },
    { method: 'DELETE', path: '/products/1' },
  ],
  checks: [
    {
      name: 'POST /products returns 201 Created',
      async run({ api }) {
        const res = await api.post('/products').send({ name: 'Mouse', price: 20 });
        status(res, 201, 'A create should return 201, not 200.');
        equal(json(res), { id: 2, name: 'Mouse', price: 20 }, 'Body of the 201 response (the new product)');
      },
    },
    {
      name: 'POST /products sets the Location header',
      async run({ api }) {
        const res = await api.post('/products').send({ name: 'Mouse', price: 20 });
        header(res, 'Location', '/products/2', 'Use res.location(`/products/${product.id}`).');
        const follow = await api.get(res.headers.location || '/products/2');
        status(follow, 200, 'GET on the Location URL should find the new product.');
      },
    },
    {
      name: 'PUT /products/1 returns 200 with the updated product',
      async run({ api }) {
        const res = await api.put('/products/1').send({ name: 'Keyboard Pro', price: 60 });
        status(res, 200);
        equal(json(res), { id: 1, name: 'Keyboard Pro', price: 60 }, 'Body of the PUT response');
      },
    },
    {
      name: 'DELETE /products/1 returns 204 with no body',
      async run({ api }) {
        const res = await api.delete('/products/1');
        status(res, 204, 'Use res.status(204).end().');
        emptyBody(res, '204 means No Content');
        const get = await api.get('/products/1');
        status(get, 404, 'The product should be gone after DELETE.');
      },
    },
    {
      name: 'PUT and DELETE on a missing product return 404',
      async run({ api }) {
        const put = await api.put('/products/99').send({ name: 'X', price: 1 });
        status(put, 404, 'PUT /products/99: product does not exist.');
        equal(json(put).error, 'Product not found', 'The "error" field');
        const del = await api.delete('/products/99');
        status(del, 404, 'DELETE /products/99: product does not exist.');
      },
    },
  ],
};
