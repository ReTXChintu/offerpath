export async function answerOnce({ llm, table }, { requestId, question }) {
  const claimed = await table.insert(requestId, { status: 'running' }).then(() => true, (e) => { if (e.code === 'DUPLICATE') return false; throw e; });
  if (!claimed) return await table.get(requestId);
  let text;
  try { ({ text } = await llm.chat({ messages: [{ role: 'user', content: question }] })); } catch (e) { await table.remove(requestId); throw e; }
  await table.set(requestId, { status: 'done', text }); return { status: 'done', text };
}
