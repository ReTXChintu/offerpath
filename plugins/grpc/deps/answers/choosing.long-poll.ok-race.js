import { EventEmitter, once } from 'node:events';

export function createNews() {
  const items = [];
  const bell = new EventEmitter();
  let count = 0;

  return {
    publish(text) {
      items.push({ id: items.length + 1, text });
      bell.emit('news');
    },
    async handler(req, res) {
      const after = Number(/after=(\d+)/.exec(req.url)?.[1] ?? 0);
      const newer = () => items.filter((item) => item.id > after);
      if (!newer().length) {
        const end = new AbortController();
        const timer = setTimeout(() => end.abort(), 25_000);
        res.on('close', () => end.abort());
        count += 1;
        await once(bell, 'news', { signal: end.signal }).catch(() => {});
        count -= 1;
        clearTimeout(timer);
      }
      if (res.destroyed) return;
      if (!newer().length) {
        res.statusCode = 204;
        return res.end();
      }
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ items: newer() }));
    },
    waiting: () => count,
  };
}
