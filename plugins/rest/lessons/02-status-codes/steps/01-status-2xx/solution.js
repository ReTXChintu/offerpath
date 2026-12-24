import express from 'express';

const app = express();
app.use(express.json());

const products = [{ id: 1, name: 'Keyboard', price: 40 }];
let nextId = 2;

const findIndex = (req) => products.findIndex((p) => p.id === Number(req.params.id));

app.get('/products/:id', (req, res) => {
  const product = products.find((p) => p.id === Number(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
});

// 201 Created + Location of the new item + the item itself
app.post('/products', (req, res) => {
  const product = { id: nextId++, name: req.body.name, price: req.body.price };
  products.push(product);
  res.status(201).location(`/products/${product.id}`).json(product);
});

// 200 OK with the updated item
app.put('/products/:id', (req, res) => {
  const i = findIndex(req);
  if (i === -1) return res.status(404).json({ error: 'Product not found' });
  products[i] = { id: products[i].id, name: req.body.name, price: req.body.price };
  res.status(200).json(products[i]);
});

// 204 No Content: success, empty body
app.delete('/products/:id', (req, res) => {
  const i = findIndex(req);
  if (i === -1) return res.status(404).json({ error: 'Product not found' });
  products.splice(i, 1);
  res.status(204).end();
});

export default app;
