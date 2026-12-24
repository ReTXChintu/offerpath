import express from 'express';

const app = express();
app.use(express.json()); // parse JSON bodies into req.body

app.post('/customers/:customerId/orders', (req, res) => {
  const customerId = Number(req.params.customerId);         // path param: string → number
  const isExpress = req.query.express === 'true';           // query: string → boolean
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  const clientVersion = req.get('x-client-version') || 'unknown'; // header (any case)

  res.status(201).json({
    customerId,
    express: isExpress,
    itemCount: items.length,
    clientVersion,
  });
});

export default app;
