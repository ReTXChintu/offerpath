export async function chatWithFallback(llm, request, { models, timeoutMs, accept }) {
  for (const model of models) {
    try {
      const { text } = await llm.chat({ ...request, model });
      return { text, model, tried: [] };
    } catch {
      // Something went wrong. Nobody will ever know what.
    }
  }
  return { text: null, model: null, tried: [] };
}
