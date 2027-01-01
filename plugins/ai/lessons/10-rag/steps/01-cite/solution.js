const RULES = `Answer the question only from the numbered texts.
After each statement, cite the text it is from, like [1].`;

/** The numbers in [1], [1][3] and [1, 3], each once, in the order of the text. */
function citedNumbers(text) {
  const groups = text.match(/\[\d+(?:\s*,\s*\d+)*\]/g) ?? [];
  return [...new Set(groups.flatMap((group) => group.match(/\d+/g).map(Number)))];
}

export async function answerFrom(llm, question, chunks) {
  const texts = chunks.map((chunk, i) => `[${i + 1}] ${chunk.text}`).join('\n\n');
  const { text } = await llm.chat({
    messages: [
      { role: 'system', content: RULES },
      { role: 'user', content: `${texts}\n\nQuestion: ${question}` },
    ],
    temperature: 0,
  });

  const cited = citedNumbers(text).map((n) => chunks[n - 1]);
  if (cited.includes(undefined)) return { text: null, sources: [] };
  return { text, sources: cited.map(({ id, title }) => ({ id, title })) };
}
