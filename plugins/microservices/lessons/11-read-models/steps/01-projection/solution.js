export async function applyEvent({ db }, { type, orderId, version, data }) {
  await db.transaction(async (tx) => {
    const row = await tx.get('order_list', orderId);
    if (row && row.version >= version) return;
    await tx.upsert('order_list', {
      id: orderId,
      ...data,
      version,
      deleted: type === 'order.deleted',
    });
  });
}

export async function listOrders({ db }) {
  const rows = await db.find('order_list', (row) => !row.deleted);
  return rows.map(({ id, status, total }) => ({ id, status, total }));
}
