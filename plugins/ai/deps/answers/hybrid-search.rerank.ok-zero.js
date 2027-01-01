export async function rerank(llm, question, rows, { k, timeoutMs }) {
  if (rows.length <= 1) return rows.slice();
  const out = [];
  try { const r = await llm.chat({ messages: [{ role: 'user', content: question + '\n' + rows.map((x, i) => `[${i + 1}] ${x.text}`).join('\n') }], temperature: 0, signal: AbortSignal.timeout(timeoutMs) });
    for (const n of JSON.parse(r.text).best) if (Number.isInteger(n) && rows[n - 1] && !out.includes(rows[n - 1])) out.push(rows[n - 1]); } catch {}
  for (const r of rows) if (!out.includes(r)) out.push(r);
  return out.slice(0, k);
}
