const HOUR = 60 * 60 * 1000;

export async function planFollowUp(queue, ticketId, hours) {
  const jobId = `follow-up-${ticketId}`;
  // Adding a job whose id exists does nothing, so the planned one goes first.
  await queue.remove(jobId);
  await queue.add(
    'follow-up',
    { ticketId },
    { jobId, delay: hours * HOUR, removeOnComplete: true, removeOnFail: true },
  );
}
