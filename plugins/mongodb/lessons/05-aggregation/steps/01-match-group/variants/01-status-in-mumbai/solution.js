export function statusInMumbai() {
  return [
    { $match: { city: 'Mumbai' } },
    { $group: { _id: '$status', orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
    { $project: { _id: 0, status: '$_id', orders: 1, revenue: 1 } },
    { $sort: { revenue: -1 } },
  ];
}
