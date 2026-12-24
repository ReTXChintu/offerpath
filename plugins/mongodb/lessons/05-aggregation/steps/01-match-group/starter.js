export function revenueByCity() {
  return [
    { $group: { _id: '$city', revenue: { $sum: '$total' } } },
    { $sort: { revenue: -1 } },
  ];
}
