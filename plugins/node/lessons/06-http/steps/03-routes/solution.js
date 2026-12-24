import http from 'node:http';

const LIMIT = 10_000;

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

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
  let nextId = 1;
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/notes' && req.method === 'GET') {
      const limit = Number(url.searchParams.get('limit'));
      const list = Number.isInteger(limit) && limit > 0 ? notes.slice(0, limit) : notes;
      return sendJson(res, 200, list);
    }
    if (url.pathname === '/notes' && req.method === 'POST') {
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
      const note = { id: nextId++, text: data.text };
      notes.push(note);
      return sendJson(res, 201, note, { Location: `/notes/${note.id}` });
    }
    const match = /^\/notes\/(\d+)$/.exec(url.pathname);
    if (match) {
      const id = Number(match[1]);
      const index = notes.findIndex((n) => n.id === id);
      if (req.method === 'GET') {
        return index === -1 ? sendJson(res, 404, { error: 'Not found' }) : sendJson(res, 200, notes[index]);
      }
      if (req.method === 'DELETE') {
        if (index === -1) return sendJson(res, 404, { error: 'Not found' });
        notes.splice(index, 1);
        res.writeHead(204);
        return res.end();
      }
      return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET, DELETE' });
    }
    sendJson(res, 404, { error: 'Not found' });
  });
}
