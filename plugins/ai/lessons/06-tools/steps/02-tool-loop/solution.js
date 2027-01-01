export async function chatWithTools({ llm, tools, run }, messages, { maxSteps }) {
  const history = [...messages];
  for (let steps = 1; steps <= maxSteps; steps++) {
    const { text, toolCalls } = await llm.chat({ messages: history, tools });
    if (toolCalls.length === 0) return { text, steps, stopped: false };
    if (steps === maxSteps) break;
    history.push({ role: 'assistant', content: text, toolCalls });
    history.push(...(await Promise.all(toolCalls.map((call) => run(call)))));
  }
  return { text: null, steps: maxSteps, stopped: true };
}
