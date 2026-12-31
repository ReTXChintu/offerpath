const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function chatBefore(llm, request, { deadlineMs, waitMs }) {
  const end = Date.now() + deadlineMs;
  for (;;) {
    try {
      return await llm.chat({ ...request, signal: AbortSignal.timeout(end - Date.now()) });
    } catch (error) {
      const canGoAway = error.status === undefined || error.status === 429 || error.status >= 500;
      const wait = error.retryAfterMs ?? waitMs;
      if (!canGoAway || Date.now() + wait >= end) throw error;
      await sleep(wait);
    }
  }
}
