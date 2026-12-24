export async function cityReport(db, city, from, to) {
  const [r] = await db
    .collection('orders')
    .aggregate([
      { $match: { city, createdAt: { $gte: from, $lt: to }, status: { $ne: 'cancelled' } } },
      {
        $facet: {
          totals: [{ $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' } } }],
          byStatus: [
            { $group: { _id: '$status', orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
            { $sort: { revenue: -1 } },
            { $project: { _id: 0, status: '$_id', orders: 1, revenue: 1 } },
          ],
          topProducts: [
            { $unwind: '$items' },
            { $group: { _id: '$items.sku', units: { $sum: '$items.qty' } } },
            { $sort: { units: -1, _id: 1 } },
            { $limit: 3 },
            { $project: { _id: 0, sku: '$_id', units: 1 } },
          ],
        },
      },
    ])
    .toArray();
  const orders = r.totals[0]?.orders ?? 0;
  const revenue = r.totals[0]?.revenue ?? 0;
  return {
    orders,
    revenue,
    avgOrder: orders ? Math.round((revenue / orders) * 100) / 100 : 0,
    byStatus: r.byStatus,
    topProducts: r.topProducts,
  };
}
