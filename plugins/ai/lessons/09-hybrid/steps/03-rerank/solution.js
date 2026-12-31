const schema = {
  type: 'object',
  properties: { best: { type: 'array', items: { type: 'integer' } } },
  required: ['best'],
  additionalProperties: false,
};

async function askForBest(llm, question, rows, timeoutMs) {
  const list = rows.map((row, i) => `[${i + 1}] ${row.text}`).join('\n\n');
  const messages = [
    { role: 'system', content: 'Which texts answer the question? Reply as {"best": [numbers]}, best first.' },
    { role: 'user', content: `Question: ${question}\n\n${list}` },
  ];
  const { text } = await llm.chat({ messages, schema, temperature: 0, signal: AbortSignal.timeout(timeoutMs) });
  const { best } = JSON.parse(text);
  if (!Array.isArray(best)) throw new Error('The reply has no list.');
  return best.map((n) => rows[n - 1]).filter(Boolean);
}

export async function rerank(llm, question, rows, { k, timeoutMs }) {
  if (rows.length < 2) return rows.slice(0, k);
  let best = [];
  try {
    best = await askForBest(llm, question, rows, timeoutMs);
  } catch (error) {
    console.warn(`No re-ranking, the search order is used: ${error.message}`);
  }
  return [...new Set([...best, ...rows])].slice(0, k);
}
