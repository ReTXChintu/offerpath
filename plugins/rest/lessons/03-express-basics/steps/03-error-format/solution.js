import express from 'express';

const app = express();
app.use(express.json());

const orders = [{ id: 1, product: 'Keyboard' }];

// One helper builds every error body (RFC 9457 Problem Details).
function problem(res, status, title, detail, extra = {}) {
  res
    .status(status)
    .type('application/problem+json')
    .json({
      type: 'about:blank',
      title,
      status,
      detail,
      instance: res.req.originalUrl,
      ...extra,
    });
}

app.get('/orders/:id', (req, res) => {
  const order = orders.find((o) => o.id === Number(req.params.id));
  if (!order) {
    return problem(res, 404, 'Not Found', `Order ${req.params.id} does not exist.`);
  }
  res.json(order);
});

app.post('/orders', (req, res) => {
  if (typeof req.body.product !== 'string') {
    return problem(res, 400, 'Bad Request', 'The request body is not valid.', {
      errors: [{ path: 'product', message: 'product is required' }],
    });
  }
  const order = { id: orders.length + 1, product: req.body.product };
  orders.push(order);
  res.status(201).json(order);
});

export default app;
