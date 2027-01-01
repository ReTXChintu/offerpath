export async function handler({ llm }, req, res) {
  const q = decodeURIComponent(req.url.split('q=')[1]); const ac = new AbortController(); let gone = false;
  res.once('close', () => { gone = !res.writableEnded; ac.abort(); });
  const it = llm.stream({ messages: [{ role: 'user', content: q }], signal: ac.signal })[Symbol.asyncIterator]();
  let first; try { first = await it.next(); } catch { if (gone) return; res.statusCode = 503; res.setHeader('content-type', 'application/json'); return res.end('{"error":"Please try again later."}'); }
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  try { for (let r = first; !r.done; r = await it.next()) res.write('data: ' + JSON.stringify({ text: r.value }) + '\n\n'); res.end('event: done\ndata: {}\n\n'); }
  catch { if (!gone) res.end('event: error\ndata: {"message":"The answer broke off."}\n\n'); }
}
