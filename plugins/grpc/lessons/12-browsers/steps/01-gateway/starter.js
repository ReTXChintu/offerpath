import grpc from '@grpc/grpc-js';

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

export function createGateway(orders) {
  return async function handler(req, res) {
    const method = req.url.split('/').pop();
    const request = await readJson(req);
    orders[method](request, (error, reply) => {
      if (error) send(res, 500, { message: error.message });
      else send(res, 200, reply);
    });
  };
}
