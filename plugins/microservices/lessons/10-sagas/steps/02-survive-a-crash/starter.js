export async function startSaga({ db, steps }, order) {
  await db.insert('sagas', { id: order.id, order, next: 0, status: 'running' });
  for (const step of steps) {
    await step.run(order, `${order.id}:${step.name}`);
  }
  await db.update('sagas', order.id, { next: steps.length, status: 'completed' });
}

export async function resumeSagas({ db, steps }) {
  // After a restart: which sagas are not finished, and where do they go on?
}
