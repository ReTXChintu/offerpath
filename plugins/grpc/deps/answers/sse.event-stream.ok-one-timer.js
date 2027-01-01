export function createStream() {
  const open = new Set();
  let timer = null;
  const toAll = (text) => open.forEach((res) => res.write(text));

  return {
    handler(req, res) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.write(':\n\n');
      open.add(res);
      timer ??= setInterval(() => toAll(':\n\n'), 15_000);
      req.on('close', () => {
        open.delete(res);
        if (open.size === 0) {
          clearInterval(timer);
          timer = null;
        }
      });
    },
    send(event, text) {
      toAll(`data:${text.replaceAll('\n', '\ndata:')}\nevent:${event}\n\n`);
    },
    clients: () => open.size,
  };
}
