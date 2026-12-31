export function createBulkhead({ limit, queue }) {
  let running = 0;
  const waiting = [];

  return async function run(task) {
    if (running < limit) {
      running += 1;
    } else if (waiting.length < queue) {
      // Woken by a task that ended: its place is ours, so the count stays.
      await new Promise((resolve) => waiting.push(resolve));
    } else {
      throw Object.assign(new Error('Too many calls are waiting'), { code: 'BULKHEAD_FULL' });
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
