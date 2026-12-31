async function advance({ db, steps }, { id, order, next }) {
  for (let i = next; i < steps.length; i++) {
    await steps[i].run(order, `${id}:${steps[i].name}`);
    await db.update('sagas', id, { next: i + 1 });
  }
  await db.update('sagas', id, { status: 'completed' });
}

export async function startSaga({ db, steps }, order) {
  const saga = { id: order.id, order, next: 0, status: 'running' };
  await db.insert('sagas', saga);
  await advance({ db, steps }, saga);
}

export async function resumeSagas({ db, steps }) {
  const unfinished = await db.find('sagas', (saga) => saga.status === 'running');
  for (const saga of unfinished) await advance({ db, steps }, saga);
}
