import http from 'node:http';

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

export function buildServer() {
  const notes = [];
  return http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') return sendJson(res, 200, { status: 'ok' });
    if (req.method === 'GET' && req.url === '/notes') return sendJson(res, 200, notes);
    if (req.method === 'POST' && req.url === '/notes') {
      const note = { id: notes.length + 1, text: req.body.text };
      notes.push(note);
      return sendJson(res, 201, note);
    }
    sendJson(res, 404, { error: 'Not found' });
  });
}
