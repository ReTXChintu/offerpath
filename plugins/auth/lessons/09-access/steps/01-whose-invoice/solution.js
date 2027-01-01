import express from 'express';

const EDITABLE = ['note', 'reference'];

export function createApp({ currentUser, invoices }) {
  const app = express();
  app.use(express.json());

  app.use(async (req, res, next) => {
    req.user = await currentUser(req);
    if (!req.user) return res.status(401).json({ error: 'not signed in' });
    next();
  });

  // The owner is part of the question, so a foreign invoice is simply not there.
  const mine = async (req, res, next) => {
    req.invoice = await invoices.findOne({ id: req.params.id, ownerId: req.user.id });
    if (!req.invoice) return res.status(404).json({ error: 'not found' });
    next();
  };

  app.get('/invoices', async (req, res) => {
    res.json(await invoices.find({ ownerId: req.user.id }));
  });

  app.get('/invoices/:id', mine, (req, res) => res.json(req.invoice));

  app.patch('/invoices/:id', mine, async (req, res) => {
    const changes = {};
    for (const field of EDITABLE) if (Object.hasOwn(req.body ?? {}, field)) changes[field] = req.body[field];
    res.json(await invoices.update(req.invoice.id, changes));
  });

  return app;
}
