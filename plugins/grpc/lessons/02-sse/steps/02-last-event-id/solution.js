export async function handler({ store, live }, req, res) {
  const lastId = req.headers['last-event-id'];
  let sent = Number(lastId ?? 0);
  let collected = lastId === undefined ? null : [];

  const send = (event) => {
    if (event.id <= sent) return;
    sent = event.id;
    res.write(`id: ${event.id}\ndata: ${event.text}\n\n`);
  };
  const stop = live.subscribe((event) => (collected ? collected.push(event) : send(event)));
  res.on('close', stop);

  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  res.flushHeaders();
  if (!collected) return;

  const missed = await store.after(sent);
  if (missed) missed.forEach(send);
  else res.write('event: reset\ndata: {}\n\n');
  collected.forEach(send);
  collected = null;
}
