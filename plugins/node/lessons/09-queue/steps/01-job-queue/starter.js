export function createQueue(concurrency) {
  return {
    add(task) {
      return task();
    },
    onIdle() {
      return Promise.resolve();
    },
  };
}
