export function revenueByCity() {
  return [
    { $match: { status: { $in: ['paid', 'shipped'] } } },
    { $group: { _id: '$city', revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
    { $project: { _id: 0, city: '$_id', revenue: 1, orders: 1 } },
    { $sort: { revenue: -1 } },
  ];
}
