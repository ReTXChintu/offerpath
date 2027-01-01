const PATIENCE_MS = 25_000;

export function createNews() {
  const items = [];

  function publish(text) {
    items.push({ id: items.length + 1, text });
  }

  function handler(req, res) {
    const after = Number(new URL(req.url, 'http://localhost').searchParams.get('after') ?? 0);
    const fresh = items.filter((item) => item.id > after);
    // This is ordinary polling: it answers at once, also when there is nothing new.
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ items: fresh }));
  }

  return { publish, handler, waiting: () => 0 };
}
