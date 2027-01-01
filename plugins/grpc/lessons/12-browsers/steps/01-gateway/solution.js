import grpc from '@grpc/grpc-js';

const METHODS = {
  '/shop.v1.Orders/GetOrder': 'GetOrder',
  '/shop.v1.Orders/CreateOrder': 'CreateOrder',
};
const HTTP_STATUS = {
  INVALID_ARGUMENT: 400,
  FAILED_PRECONDITION: 400,
  UNAUTHENTICATED: 401,
  PERMISSION_DENIED: 403,
  NOT_FOUND: 404,
  ALREADY_EXISTS: 409,
  ABORTED: 409,
  RESOURCE_EXHAUSTED: 429,
  UNAVAILABLE: 503,
  DEADLINE_EXCEEDED: 504,
};
const DEFAULT_TIMEOUT_MS = 10_000;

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
    const method = METHODS[req.url];
    if (!method) return send(res, 404, { code: 'unimplemented', message: 'There is no such method.' });
    if (req.method !== 'POST') return send(res, 405, { code: 'unimplemented', message: 'Use POST.' });

    let request;
    try {
      request = await readJson(req);
    } catch {
      return send(res, 400, { code: 'invalid_argument', message: 'The body is not JSON.' });
    }

    const metadata = new grpc.Metadata();
    if (req.headers.authorization) metadata.set('authorization', req.headers.authorization);
    const timeoutMs = Number(req.headers['connect-timeout-ms']) || DEFAULT_TIMEOUT_MS;
    const deadline = new Date(Date.now() + timeoutMs);

    const call = orders[method](request, metadata, { deadline }, (error, reply) => {
      if (!error) return send(res, 200, reply);
      const name = grpc.status[error.code] ?? 'UNKNOWN';
      send(res, HTTP_STATUS[name] ?? 500, { code: name.toLowerCase(), message: error.details });
    });
    res.on('close', () => call.cancel());
  };
}
