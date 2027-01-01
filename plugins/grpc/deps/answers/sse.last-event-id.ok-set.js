export async function handler({ store, live }, req, res) {
  const header = req.headers['last-event-id'];
  const done = new Set();
  const queue = [];
  let ready = header === undefined;
  const write = ({ id, text }) => {
    if (done.has(id)) return;
    done.add(id);
    res.write(`data: ${text}\nid: ${id}\n\n`);
  };
  const end = live.subscribe((event) => {
    if (ready) write(event);
    else queue.push(event);
  });
  req.on('close', end);
  res.writeHead(200, { 'Content-Type': 'text/event-stream' }).flushHeaders();
  if (ready) return;
  const old = await store.after(Number(header));
  if (old === null) res.write('event: reset\ndata: {}\n\n');
  for (const event of [...(old ?? []), ...queue]) write(event);
  ready = true;
}
