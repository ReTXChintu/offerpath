export async function answerOnce({ llm, table }, { requestId, question }) {
  try {
    await table.insert(requestId, { status: 'running' });
  } catch (error) {
    if (error.code !== 'DUPLICATE') throw error;
    return table.get(requestId);
  }

  try {
    const { text } = await llm.chat({ messages: [{ role: 'user', content: question }] });
    const row = { status: 'done', text };
    await table.set(requestId, row);
    return row;
  } catch (error) {
    await table.remove(requestId);
    throw error;
  }
}
