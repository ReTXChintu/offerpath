export function topProducts(limit) {
  return [
    { $match: { status: { $in: ['paid', 'shipped'] } } },
    { $group: { _id: '$items.sku', units: { $sum: '$items.qty' } } },
    { $sort: { units: -1 } },
    { $limit: limit },
  ];
}
