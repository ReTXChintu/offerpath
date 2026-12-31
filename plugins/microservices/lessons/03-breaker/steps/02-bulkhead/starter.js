export function createBulkhead({ limit, queue }) {
  let running = 0;

  return async function run(task) {
    running += 1;
    try {
      return await task();
    } finally {
      running -= 1;
    }
  };
}
