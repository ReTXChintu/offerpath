const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function chatBefore(llm, request, { deadlineMs, waitMs }) {
  for (;;) {
    try {
      return await llm.chat({ ...request, signal: AbortSignal.timeout(deadlineMs) });
    } catch (error) {
      await sleep(waitMs);
    }
  }
}
