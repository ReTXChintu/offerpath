export async function compact(llm, state, { max, keep }) {
  if (state.recent.length <= max) return state;
  const old = state.recent.splice(0, state.recent.length - keep);
  const { text } = await llm.chat({
    messages: [{ role: 'user', content: `Summarise:\n${old.map((m) => m.content).join('\n')}` }],
  });
  return { summary: text, recent: state.recent };
}
