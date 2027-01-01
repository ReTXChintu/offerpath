const RULES = `Summarise the conversation so far in a short paragraph.
Keep names, numbers, decisions and open questions. If there is an earlier summary, include what it says.`;

export async function compact(llm, state, { max, keep }) {
  const { summary, recent } = state;
  if (recent.length <= max) return state;

  let border = recent.length - keep;
  while (border > 0 && recent[border]?.role !== 'user') border -= 1;
  if (border <= 0) return state;

  const lines = recent.slice(0, border).map((m) => `${m.role}: ${m.content}`);
  if (summary) lines.unshift(`Earlier summary: ${summary}`);
  try {
    const { text } = await llm.chat({
      messages: [
        { role: 'system', content: RULES },
        { role: 'user', content: lines.join('\n') },
      ],
    });
    if (!text.trim()) return state;
    return { summary: text, recent: recent.slice(border) };
  } catch (error) {
    console.warn(`The conversation was not compacted: ${error.message}`);
    return state;
  }
}
