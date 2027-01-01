export async function handler({ store, live }, req, res) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  res.flushHeaders();

  const send = (event) => res.write(`data: ${event.text}\n\n`);

  const missed = await store.after(Number(req.headers['last-event-id'] ?? 0));
  missed.forEach(send);

  // What was published while the store was read?
  live.subscribe(send);
}
