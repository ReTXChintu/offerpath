export async function placeOrder({ db, net, inventoryDb }, { id, sku, quantity }) {
  // Reads another team's table.
  const item = await inventoryDb.get('stock', sku);
  if (!item || item.left < quantity) {
    return { status: 409, body: { error: 'out of stock' } };
  }
  await db.insert('orders', { id, sku, quantity, status: 'placed' });
  return { status: 201, body: { id, status: 'placed' } };
}
