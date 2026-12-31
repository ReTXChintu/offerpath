const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function undoUntilItWorks(step, order) {
  for (;;) {
    try {
      return await step.undo(order);
    } catch {
      await sleep(1000);
    }
  }
}

export async function runSaga(steps, order) {
  const started = [];
  for (const step of steps) {
    started.push(step);
    try {
      await step.run(order);
    } catch (error) {
      for (const previous of started.reverse()) await undoUntilItWorks(previous, order);
      return { status: 'cancelled', failedStep: step.name, reason: error.message };
    }
  }
  return { status: 'completed' };
}
