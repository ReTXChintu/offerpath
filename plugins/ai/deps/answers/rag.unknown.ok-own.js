const R = 'I can’t find that in our help pages. Would you like to ask our support team?';
export async function support({ llm, search }, q) { const c = []; for (const x of await search(q)) if (x.score >= 0.3) c.push(x); const no = () => ({ status: 'unknown', text: R, sources: [] }); if (!c.length) return no();
  const { text } = await llm.chat({ messages: [{ role: 'user', content: 'If unsure say NO_ANSWER.\n' + c.map((x, i) => `[${i + 1}] ${x.text}`).join('\n') + '\n' + q }] }); if (/^\W*NO_ANSWER\W*$/.test(text)) return no();
  const n = [...text.matchAll(/\[(\d+)\]/g)].map((m) => +m[1]); if (!n.length || n.some((i) => !c[i - 1])) return no(); return { status: 'answered', text, sources: [...new Set(n)].map((i) => ({ id: c[i - 1].id, title: c[i - 1].title })) }; }
