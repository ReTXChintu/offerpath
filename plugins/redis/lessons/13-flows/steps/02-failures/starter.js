export function watchFailures(worker, alert) {
  worker.on('failed', (job, error) => {
    alert({ name: job.name, id: job.id, reason: error.message });
  });
}

export async function retryFailed(queue, name) {
  const count = await queue.getFailedCount();
  await queue.retryJobs();
  return count;
}
