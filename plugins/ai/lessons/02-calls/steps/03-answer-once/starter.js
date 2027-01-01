export async function answerOnce({ llm, table }, { requestId, question }) {
  const existing = await table.get(requestId);
  if (existing) return existing;
  const { text } = await llm.chat({ messages: [{ role: 'user', content: question }] });
  await table.set(requestId, { status: 'done', text });
  return { status: 'done', text };
}
