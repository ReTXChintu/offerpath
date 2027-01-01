const MIN_SCORE = 0.3;
const REFUSAL = 'I can’t find that in our help pages. Would you like to ask our support team?';

/** The last step's function: one call, with numbered chunks. `rule` is added to the system prompt. */
async function ask(llm, question, chunks, rule) {
  const texts = chunks.map((chunk, i) => `[${i + 1}] ${chunk.text}`).join('\n\n');
  const { text } = await llm.chat({
    messages: [
      { role: 'system', content: `Answer only from the numbered texts, and cite them like [1]. ${rule}` },
      { role: 'user', content: `${texts}\n\nQuestion: ${question}` },
    ],
    temperature: 0,
  });
  const groups = text.match(/\[\d+(?:\s*,\s*\d+)*\]/g) ?? [];
  const cited = [...new Set(groups.flatMap((g) => g.match(/\d+/g).map(Number)))].map((n) => chunks[n - 1]);
  if (cited.includes(undefined)) return { text: null, sources: [] };
  return { text, sources: cited.map(({ id, title }) => ({ id, title })) };
}

export async function support({ llm, search }, question) {
  const chunks = await search(question);
  const { text, sources } = await ask(llm, question, chunks, 'If you are not sure, say so.');
  return { status: 'answered', text, sources };
}
