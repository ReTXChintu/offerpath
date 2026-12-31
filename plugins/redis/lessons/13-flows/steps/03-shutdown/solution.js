import { setTimeout as sleep } from 'node:timers/promises';

export function createShutdown({ worker, queue, db, graceMs }) {
  let stopping = null;

  async function stop() {
    const result = await Promise.race([
      worker.close().then(() => 'clean'),
      sleep(graceMs, 'forced', { ref: false }),
    ]);
    // The running jobs needed these until now.
    await queue.close();
    await db.close();
    return result;
  }

  return function shutdown() {
    stopping ??= stop();
    return stopping;
  };
}
