const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetryAfter(call, { attempts, maxWaitMs }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if (attempt === attempts) throw error;
      await sleep(1000);
    }
  }
}
