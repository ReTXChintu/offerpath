async function runJobs(jobs, handler, { maxAttempts = 3 } = {}) {
  const doneKeys = new Set();
  const done = [];
  const deadLetter = [];
  for (const job of jobs) {
    if (doneKeys.has(job.key)) continue; // a redelivery: already done
    let lastError = null;
    let ok = false;
    for (let attempt = 1; attempt <= maxAttempts && !ok; attempt++) {
      try {
        await handler(job.payload);
        ok = true;
      } catch (err) {
        lastError = err;
      }
    }
    if (ok) {
      doneKeys.add(job.key);
      done.push(job.key);
    } else {
      deadLetter.push({ id: job.id, key: job.key, attempts: maxAttempts, error: lastError.message });
    }
  }
  return { done, deadLetter };
}
