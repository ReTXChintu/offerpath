const ONE_DAY = 24 * 60 * 60 * 1000;
const planned = new Map();

export async function planReminder(queue, orderId) {
  if (planned.has(orderId)) return;
  const job = await queue.add('remind', { orderId }, { delay: ONE_DAY });
  planned.set(orderId, job.id);
}

export async function cancelReminder(queue, orderId) {
  const id = planned.get(orderId);
  if (!id) return false;
  await queue.remove(id);
  return true;
}
