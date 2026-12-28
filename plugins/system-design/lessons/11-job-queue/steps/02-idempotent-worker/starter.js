async function runJobs(jobs, handler, { maxAttempts = 3 } = {}) {
  const done = [];
  const deadLetter = [];
  for (const job of jobs) {
    try {
      await handler(job.payload);
      done.push(job.key);
    } catch (err) {
      deadLetter.push({ id: job.id, key: job.key, attempts: 1, error: err.message });
    }
  }
  return { done, deadLetter };
}
