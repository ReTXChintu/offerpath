export function watchFailures(worker, alert) {
  worker.on('failed', (job, error) => {
    // The job can be missing, when it was removed or failed for having stalled too often.
    if (!job) return;
    const lastAttempt = job.attemptsMade >= (job.opts.attempts ?? 1);
    if (lastAttempt || error.name === 'UnrecoverableError') {
      alert({ name: job.name, id: job.id, reason: error.message });
    }
  });
}

export async function retryFailed(queue, name) {
  const failed = (await queue.getFailed()).filter((job) => job.name === name);
  await Promise.all(failed.map((job) => job.retry()));
  return failed.length;
}
