const ONE_DAY = 24 * 60 * 60 * 1000;

const reminderId = (orderId) => `reminder-${orderId}`;

export async function planReminder(queue, orderId) {
  await queue.add(
    'remind',
    { orderId },
    // A finished job that stays would block its id for the next reminder.
    { jobId: reminderId(orderId), delay: ONE_DAY, removeOnComplete: true, removeOnFail: true },
  );
}

export async function cancelReminder(queue, orderId) {
  const id = reminderId(orderId);
  // remove() also answers 1 when there is no such job, so look first; 0 means a worker has it.
  if (!(await queue.getJob(id))) return false;
  return (await queue.remove(id)) === 1;
}
