import express from 'express';

const app = express();
app.use(express.json());

const products = [{ id: 1, name: 'Keyboard', price: 40 }];
let nextId = 2;

app.get('/products/:id', (req, res) => {
  const product = products.find((p) => p.id === Number(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
});

// TODO: should be 201 + Location header + the new product
app.post('/products', (req, res) => {
  const product = { id: nextId++, name: req.body.name, price: req.body.price };
  products.push(product);
  res.json({ success: true });
});

// TODO: should be 200 with the updated product (404 if missing)
app.put('/products/:id', (req, res) => {
  const i = products.findIndex((p) => p.id === Number(req.params.id));
  products[i] = { id: products[i].id, name: req.body.name, price: req.body.price };
  res.json({ success: true });
});

// TODO: should be 204 with an empty body (404 if missing)
app.delete('/products/:id', (req, res) => {
  const i = products.findIndex((p) => p.id === Number(req.params.id));
  products.splice(i, 1);
  res.status(200).json({ message: 'Product deleted' });
});

export default app;
