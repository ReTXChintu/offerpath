const HOUR = 60 * 60 * 1000;

export async function planFollowUp(queue, ticketId, hours) {
  await queue.add('follow-up', { ticketId }, { jobId: `follow-up-${ticketId}`, delay: hours * HOUR });
}
