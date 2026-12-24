const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetry(task, { retries, baseMs }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task(attempt);
    } catch (err) {
      if (err?.retryable === false || attempt > retries) throw err;
      await sleep(baseMs * 2 ** (attempt - 1));
    }
  }
}
