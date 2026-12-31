export function gracefulShutdown({ server, db, exit, timeoutMs }) {
  return async function onSigterm() {
    // TODO: finish the open requests first, then close the database, then exit.
    exit(0);
  };
}
