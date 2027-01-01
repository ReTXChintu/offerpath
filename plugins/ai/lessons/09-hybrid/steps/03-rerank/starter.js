const schema = {
  type: 'object',
  properties: { best: { type: 'array', items: { type: 'integer' } } },
  required: ['best'],
  additionalProperties: false,
};

export async function rerank(llm, question, rows, { k, timeoutMs }) {
  const list = rows.map((row, i) => `[${i + 1}] ${row.text}`).join('\n\n');
  const messages = [
    { role: 'system', content: 'Which texts answer the question? Reply as {"best": [numbers]}, best first.' },
    { role: 'user', content: `Question: ${question}\n\n${list}` },
  ];
  const { text } = await llm.chat({ messages, schema, temperature: 0 });
  // Believes everything the model says.
  return JSON.parse(text).best.map((n) => rows[n - 1]).slice(0, k);
}
