const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetry(call, { attempts, baseMs, capMs, deadlineMs, random = Math.random }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if (attempt === attempts) throw error;
      await sleep(baseMs);
    }
  }
}
