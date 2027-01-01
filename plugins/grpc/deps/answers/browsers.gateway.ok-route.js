import { Metadata, status } from '@grpc/grpc-js';

const HTTP = { 3: 400, 5: 404, 6: 409, 7: 403, 8: 429, 9: 400, 10: 409, 14: 503, 16: 401, 4: 504 };

export const createGateway = (orders) => (req, res) => {
  const reply = (code, body) => {
    res.statusCode = code;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  };
  const name = /^\/shop\.v1\.Orders\/(GetOrder|CreateOrder)$/.exec(req.url)?.[1];
  if (!name) return reply(404, { code: 'unimplemented' });
  if (req.method !== 'POST') return reply(405, { code: 'unimplemented' });

  let text = '';
  req.setEncoding('utf8');
  req.on('data', (part) => (text += part));
  req.on('end', () => {
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return reply(400, { code: 'invalid_argument', message: 'not JSON' });
    }
    const metadata = new Metadata();
    const { authorization } = req.headers;
    if (authorization) metadata.add('authorization', authorization);
    const ms = parseInt(req.headers['connect-timeout-ms'] ?? '10000', 10);
    const call = orders[name.replace(/^./, (c) => c.toLowerCase())](body, metadata, { deadline: Date.now() + ms }, (e, value) => {
      if (res.destroyed) return;
      if (e) reply(HTTP[e.code] ?? 500, { code: status[e.code].toLowerCase(), message: e.details });
      else reply(200, value);
    });
    res.once('close', () => res.writableFinished || call.cancel());
  });
};
