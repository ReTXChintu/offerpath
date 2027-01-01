export async function answerFrom(llm, q, chunks) {
  const { text } = await llm.chat({ messages: [{ role: 'user', content: `Only use these and cite.\n${chunks.map((c, i) => `[${i + 1}]\n${c.title}\n${c.text}`).join('\n')}\n${q}` }] });
  const ns = [...text.matchAll(/\[([\d,\s]+)\]/g)].flatMap((m) => m[1].split(',').map(Number)); if (ns.some((n) => n < 1 || n > chunks.length)) return { text: null, sources: [] };
  return { text, sources: [...new Set(ns)].map((n) => ({ id: chunks[n - 1].id, title: chunks[n - 1].title })) };
}
