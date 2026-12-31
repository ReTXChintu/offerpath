export function createShutdown({ worker, queue, db, graceMs }) {
  return async function shutdown() {
    await db.close();
    await queue.close();
    await worker.close();
    return 'clean';
  };
}
