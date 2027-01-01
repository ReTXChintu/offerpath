const OUR_FAULT = [400, 401, 403];

export async function chatWithFallback(llm, request, { models, timeoutMs, accept }) {
  const tried = [];
  for (const model of models) {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const reply = await llm.chat({ ...request, model, signal });
      if (accept(reply)) return { text: reply.text, model, tried };
      tried.push({ model, reason: 'rejected' });
    } catch (error) {
      if (OUR_FAULT.includes(error.status)) throw error;
      const reason = signal.aborted ? 'timeout' : error.status ? `status ${error.status}` : 'no answer';
      tried.push({ model, reason });
    }
  }
  throw Object.assign(new Error('No model gave a usable answer.'), { code: 'ALL_FAILED', tried });
}
