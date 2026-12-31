export async function getOrder(orders, customerId, orderId) {
  const { resource } = await orders.item(orderId, customerId).read();
  return resource ?? null;
}

export async function latestOrders(orders, customerId, count) {
  const query = {
    query: 'SELECT * FROM c WHERE c.customerId = @customer ORDER BY c.at DESC OFFSET 0 LIMIT @count',
    parameters: [
      { name: '@customer', value: customerId },
      { name: '@count', value: count },
    ],
  };
  const { resources } = await orders.items.query(query, { partitionKey: customerId }).fetchAll();
  return resources;
}
