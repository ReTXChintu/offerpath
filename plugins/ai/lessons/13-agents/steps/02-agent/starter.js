export async function runAgent({ llm, tools, run }, goal, { maxSteps, maxTokens }) {
  const messages = [
    { role: 'system', content: 'Reach the goal with the tools. Reply without a tool call when you are done.' },
    { role: 'user', content: goal },
  ];
  // The loop from the tools lesson. It has one brake; the task wants three.
  for (let steps = 1; steps <= maxSteps; steps++) {
    const { text, toolCalls } = await llm.chat({ messages, tools });
    if (toolCalls.length === 0) return { status: 'done', text, steps };
    messages.push({ role: 'assistant', content: text, toolCalls });
    messages.push(...(await Promise.all(toolCalls.map((call) => run(call)))));
  }
  return { status: 'out_of_steps', text: null, steps: maxSteps };
}
