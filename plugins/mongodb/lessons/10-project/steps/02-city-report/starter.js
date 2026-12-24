export async function cityReport(db, city, from, to) {
  const orders = await db
    .collection('orders')
    .find({ city, createdAt: { $gte: from, $lte: to } })
    .toArray();
  const revenue = orders.reduce((s, o) => s + o.total, 0);
  return {
    orders: orders.length,
    revenue,
    avgOrder: revenue / orders.length,
    byStatus: [],
    topProducts: [],
  };
}
