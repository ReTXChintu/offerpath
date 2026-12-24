export function statusInMumbai() {
  return [
    { $group: { _id: '$status', orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
    { $sort: { revenue: -1 } },
  ];
}
