export async function handler({ llm }, req, res) {
  const question = new URL(req.url, 'http://localhost').searchParams.get('q');
  const messages = [{ role: 'user', content: question }];
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for await (const text of llm.stream({ messages })) {
    res.write(`data: ${JSON.stringify({ text })}\n\n`);
  }
  res.end();
}
