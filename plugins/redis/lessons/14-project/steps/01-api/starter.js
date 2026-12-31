const LIMIT = 5;
const WINDOW_SECONDS = 10;

async function readJson(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  return JSON.parse(text);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

export function createApi({ redis, queue }) {
  return async function handler(req, res) {
    if (req.method === 'POST' && req.url === '/reports') {
      const { customerId, month } = await readJson(req);
      const job = await queue.add('build', { customerId, month });
      return send(res, 202, { id: job.id, status: 'queued' });
    }

    if (req.method === 'GET' && req.url.startsWith('/reports/')) {
      const id = req.url.slice('/reports/'.length);
      return send(res, 200, { id, status: 'queued' });
    }

    return send(res, 404, { error: 'not found' });
  };
}
