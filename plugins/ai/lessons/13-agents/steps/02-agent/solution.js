export async function runAgent({ llm, tools, run }, goal, { maxSteps, maxTokens }) {
  const messages = [
    { role: 'system', content: 'Reach the goal with the tools. Reply without a tool call when you are done.' },
    { role: 'user', content: goal },
  ];
  const asked = new Map();
  let tokens = 0;

  /** Notes a call, and says how often it has been asked for now. */
  function count({ name, arguments: args }) {
    const key = `${name} ${args}`;
    asked.set(key, (asked.get(key) ?? 0) + 1);
    return asked.get(key);
  }

  for (let steps = 1; ; steps++) {
    const { text, toolCalls, usage } = await llm.chat({ messages, tools });
    tokens += usage.input + usage.output;
    const end = (status) => ({ status, text: status === 'done' ? text : null, steps, tokens });

    if (toolCalls.length === 0) return end('done');
    if (tokens >= maxTokens) return end('out_of_budget');
    if (toolCalls.map(count).some((times) => times >= 3)) return end('stuck');
    if (steps >= maxSteps) return end('out_of_steps');

    messages.push({ role: 'assistant', content: text, toolCalls });
    messages.push(...(await Promise.all(toolCalls.map((call) => run(call)))));
  }
}
