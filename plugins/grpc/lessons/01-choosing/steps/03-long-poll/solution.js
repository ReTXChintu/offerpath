const PATIENCE_MS = 25_000;

export function createNews() {
  const items = [];
  const waiting = new Set();

  const answer = (res, list) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ items: list }));
  };

  function publish(text) {
    const item = { id: items.length + 1, text };
    items.push(item);
    for (const visitor of [...waiting]) {
      visitor.leave();
      answer(visitor.res, [item]);
    }
  }

  function handler(req, res) {
    const after = Number(new URL(req.url, 'http://localhost').searchParams.get('after') ?? 0);
    const fresh = items.filter((item) => item.id > after);
    if (fresh.length > 0) return answer(res, fresh);

    const visitor = { res, leave };
    const timer = setTimeout(() => {
      leave();
      res.writeHead(204).end();
    }, PATIENCE_MS);
    function leave() {
      waiting.delete(visitor);
      clearTimeout(timer);
    }
    waiting.add(visitor);
    res.on('close', leave);
  }

  return { publish, handler, waiting: () => waiting.size };
}
