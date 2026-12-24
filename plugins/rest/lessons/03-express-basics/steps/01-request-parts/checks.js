import { status, equal, json } from './assert.js';

const ITEMS = { items: [{ sku: 'A1', qty: 2 }, { sku: 'B7', qty: 1 }] };

export default {
  demo: [
    { method: 'POST', path: '/customers/42/orders?express=true', headers: { 'X-Client-Version': '2.1' }, body: JSON.stringify(ITEMS) },
    { method: 'POST', path: '/customers/7/orders?express=false', body: '{"items":[]}' },
  ],
  checks: [
    {
      name: 'customerId from the path is a number',
      async run({ api }) {
        const res = await api.post('/customers/42/orders').send(ITEMS);
        status(res, 201);
        equal(json(res).customerId, 42, 'customerId (a number, not the string "42")');
      },
    },
    {
      name: 'express from the query is a real boolean',
      async run({ api }) {
        const a = await api.post('/customers/1/orders?express=true').send(ITEMS);
        equal(json(a).express, true, 'express for ?express=true');
        const b = await api.post('/customers/1/orders?express=false').send(ITEMS);
        equal(b.body.express, false, 'express for ?express=false (the string "false" is truthy — compare with === "true")');
        const c = await api.post('/customers/1/orders').send(ITEMS);
        equal(c.body.express, false, 'express when the query is missing');
      },
    },
    {
      name: 'itemCount comes from the JSON body',
      async run({ api }) {
        const res = await api.post('/customers/1/orders').send(ITEMS);
        status(res, 201);
        equal(json(res).itemCount, 2, 'itemCount (is express.json() added? without it req.body is undefined)');
        const empty = await api.post('/customers/1/orders').send({});
        status(empty, 201, 'A body without "items" should still work.');
        equal(empty.body.itemCount, 0, 'itemCount when "items" is missing');
      },
    },
    {
      name: 'clientVersion comes from the X-Client-Version header',
      async run({ api }) {
        const res = await api.post('/customers/1/orders').set('X-Client-Version', '2.1').send(ITEMS);
        equal(json(res).clientVersion, '2.1', 'clientVersion (Node stores header names in lowercase — use req.get())');
        const none = await api.post('/customers/1/orders').send(ITEMS);
        equal(none.body.clientVersion, 'unknown', 'clientVersion when the header is missing');
      },
    },
  ],
};
