export async function handler({ llm }, req, res) {
  const question = new URL(req.url, 'http://localhost').searchParams.get('q');
  const messages = [{ role: 'user', content: question }];
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const start = () => res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });

  try {
    for await (const text of llm.stream({ messages, signal: controller.signal })) {
      if (!res.headersSent) start();
      res.write(`data: ${JSON.stringify({ text })}\n\n`);
    }
    if (!res.headersSent) start();
    send('done', {});
  } catch {
    if (controller.signal.aborted) return;
    if (!res.headersSent) {
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Please try again later.' }));
      return;
    }
    send('error', { message: 'The answer broke off.' });
  }
  res.end();
}
