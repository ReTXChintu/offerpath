const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function chatWithRetry(llm, request, { attempts, timeoutMs, baseMs, random = Math.random }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await llm.chat(request);
    } catch (error) {
      if (attempt === attempts) throw error;
      await sleep(baseMs);
    }
  }
}
