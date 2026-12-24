export async function withRetry(task, { retries, baseMs }) {
  let attempt = 1;
  while (true) {
    try {
      return await task(attempt);
    } catch (err) {
      if (attempt > retries) throw err;
      attempt += 1;
    }
  }
}
