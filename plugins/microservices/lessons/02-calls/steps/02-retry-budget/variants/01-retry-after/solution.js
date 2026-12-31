const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetryAfter(call, { attempts, maxWaitMs }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if (error.status !== 429 || attempt === attempts) throw error;
      const wait = Number(error.headers?.['retry-after'] ?? 1) * 1000;
      if (wait > maxWaitMs) throw error;
      await sleep(wait);
    }
  }
}
