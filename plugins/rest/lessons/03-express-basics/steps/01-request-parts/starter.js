import express from 'express';

const app = express();
// TODO: something is missing here, so req.body is undefined...

app.post('/customers/:customerId/orders', (req, res) => {
  // TODO: convert the types and read every part correctly
  res.status(201).json({
    customerId: req.params.customerId,        // TODO: must be a number
    express: req.query.express,               // TODO: must be a boolean
    itemCount: 0,                             // TODO: length of req.body.items
    clientVersion: req.headers['X-Client-Version'], // TODO: header, or 'unknown'
  });
});

export default app;
