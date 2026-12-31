export async function runSaga(steps, order) {
  const done = [];
  for (const step of steps) {
    try {
      await step.run(order);
      done.push(step);
    } catch (error) {
      for (const previous of done) await previous.undo(order);
      return { status: 'cancelled', failedStep: step.name, reason: error.message };
    }
  }
  return { status: 'completed' };
}
