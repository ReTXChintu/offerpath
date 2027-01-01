export async function chatWithTools(d, messages, { maxSteps }, steps = 1) {
  const r = await d.llm.chat({ messages, tools: d.tools });
  if (!r.toolCalls.length) return { text: r.text, steps, stopped: false };
  if (steps >= maxSteps) return { text: null, steps, stopped: true };
  const results = await Promise.all(r.toolCalls.map(d.run));
  return chatWithTools(d, messages.concat({ role: 'assistant', content: r.text, toolCalls: r.toolCalls }, results), { maxSteps }, steps + 1);
}
