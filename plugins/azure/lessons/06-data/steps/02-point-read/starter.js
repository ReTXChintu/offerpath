export async function getOrder(orders, customerId, orderId) {
  const { resources } = await orders.items.query(`SELECT * FROM c WHERE c.id = '${orderId}'`).fetchAll();
  return resources[0];
}

export async function latestOrders(orders, customerId, count) {
  const { resources } = await orders.items.query(`SELECT * FROM c WHERE c.customerId = '${customerId}'`).fetchAll();
  return resources.slice(0, count);
}
