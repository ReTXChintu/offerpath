export async function chatWithTools({ llm, tools, run }, messages, { maxSteps }) {
  let steps = 0;
  for (;;) {
    const { text, toolCalls } = await llm.chat({ messages, tools });
    steps += 1;
    if (toolCalls.length === 0) return { text, steps, stopped: false };
    messages.push(await run(toolCalls[0]));
  }
}
