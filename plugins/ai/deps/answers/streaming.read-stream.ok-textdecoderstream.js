export async function* readText(body) {
  const d = new TextDecoder('utf-8'); let buf = '';
  for await (const c of body) { buf += d.decode(c, { stream: true });
    let i; while ((i = buf.indexOf('\n\n')) >= 0) { const ev = buf.slice(0, i); buf = buf.slice(i + 2);
      if (!ev.startsWith('data: ')) continue; const s = ev.slice(6); if (s === '[DONE]') return; const t = JSON.parse(s).choices?.[0]?.delta?.content; if (t) yield t; } }
  const e = new Error('x'); e.code = 'BROKEN_OFF'; throw e;
}
