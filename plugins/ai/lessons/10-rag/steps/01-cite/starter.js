export async function answerFrom(llm, question, chunks) {
  const { text } = await llm.chat({
    messages: [
      { role: 'system', content: 'Answer the question.' },
      { role: 'user', content: `${chunks.map((c) => c.text).join('\n')}\n\n${question}` },
    ],
    temperature: 0,
  });
  // TODO: number the chunks, and return only the sources that are cited
  return { text, sources: chunks.map(({ id, title }) => ({ id, title })) };
}
