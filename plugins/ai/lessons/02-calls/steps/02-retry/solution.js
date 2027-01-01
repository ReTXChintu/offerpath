const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// No status: a timeout, or nobody answered.
const canGoAway = ({ status }) => status === undefined || status === 429 || status >= 500;

export async function chatWithRetry(llm, request, { attempts, timeoutMs, baseMs, random = Math.random }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await llm.chat({ ...request, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      if (!canGoAway(error) || attempt === attempts) throw error;
      await sleep(error.retryAfterMs ?? random() * baseMs * 2 ** (attempt - 1));
    }
  }
}
