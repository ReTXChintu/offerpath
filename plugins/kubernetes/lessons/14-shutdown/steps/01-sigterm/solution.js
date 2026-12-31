export function gracefulShutdown({ server, db, exit, timeoutMs }) {
  let stopping = false;

  return async function onSigterm() {
    if (stopping) return;
    stopping = true;

    const timer = setTimeout(() => exit(1), timeoutMs);
    try {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await db.end();
      clearTimeout(timer);
      exit(0);
    } catch {
      clearTimeout(timer);
      exit(1);
    }
  };
}
