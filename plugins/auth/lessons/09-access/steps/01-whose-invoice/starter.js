import express from 'express';

export function createApp({ currentUser, invoices }) {
  const app = express();
  app.use(express.json());

  app.use(async (req, res, next) => {
    req.user = await currentUser(req);
    if (!req.user) return res.status(401).json({ error: 'not signed in' });
    next();
  });

  app.get('/invoices', async (req, res) => {
    res.json(await invoices.find({ ...req.query }));
  });

  app.get('/invoices/:id', async (req, res) => {
    const invoice = await invoices.findOne({ id: req.params.id });
    if (!invoice) return res.status(404).json({ error: 'not found' });
    res.json(invoice);
  });

  app.patch('/invoices/:id', async (req, res) => {
    const invoice = await invoices.findOne({ id: req.params.id });
    if (!invoice) return res.status(404).json({ error: 'not found' });
    res.json(await invoices.update(invoice.id, req.body));
  });

  return app;
}
