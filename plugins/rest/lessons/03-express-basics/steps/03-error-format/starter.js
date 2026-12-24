import express from 'express';

const app = express();
app.use(express.json());

const orders = [{ id: 1, product: 'Keyboard' }];

// TODO: send an RFC 9457 problem:
// status code + Content-Type application/problem+json +
// { type: 'about:blank', title, status, detail, instance, ...extra }
function problem(res, status, title, detail, extra = {}) {
  res.status(status).json({ message: detail });
}

app.get('/orders/:id', (req, res) => {
  const order = orders.find((o) => o.id === Number(req.params.id));
  if (!order) {
    // TODO: use problem(res, 404, 'Not Found', `Order ${id} does not exist.`)
    return res.status(404).send('not found');
  }
  res.json(order);
});

app.post('/orders', (req, res) => {
  if (typeof req.body.product !== 'string') {
    // TODO: use problem(...) with status 400, title 'Bad Request'
    // and extra { errors: [{ path: 'product', message: 'product is required' }] }
    return res.status(400).json({ msg: 'bad' });
  }
  const order = { id: orders.length + 1, product: req.body.product };
  orders.push(order);
  res.status(201).json(order);
});

export default app;
