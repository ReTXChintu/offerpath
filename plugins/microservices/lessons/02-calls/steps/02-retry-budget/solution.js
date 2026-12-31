const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TEMPORARY = [429, 502, 503, 504];

export async function withRetry(call, { attempts, baseMs, capMs, deadlineMs, random = Math.random }) {
  const start = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      const temporary = error.status === undefined || TEMPORARY.includes(error.status);
      if (!temporary || attempt === attempts) throw error;
      const wait = random() * Math.min(capMs, baseMs * 2 ** (attempt - 1));
      if (Date.now() + wait - start > deadlineMs) throw error;
      await sleep(wait);
    }
  }
}
