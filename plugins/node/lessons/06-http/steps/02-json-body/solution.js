import http from 'node:http';

const LIMIT = 10_000;

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

/** The body as text, or null when it is larger than LIMIT bytes. */
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMIT) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function buildServer() {
  const notes = [];
  return http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/health') return sendJson(res, 200, { status: 'ok' });
    if (req.method === 'GET' && req.url === '/notes') return sendJson(res, 200, notes);
    if (req.method === 'POST' && req.url === '/notes') {
      const text = await readBody(req);
      if (text === null) return sendJson(res, 413, { error: 'Body too large' });
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON' });
      }
      if (typeof data?.text !== 'string' || !data.text.trim())
        return sendJson(res, 400, { error: 'text is required' });
      const note = { id: notes.length + 1, text: data.text };
      notes.push(note);
      return sendJson(res, 201, note, { Location: `/notes/${note.id}` });
    }
    sendJson(res, 404, { error: 'Not found' });
  });
}
