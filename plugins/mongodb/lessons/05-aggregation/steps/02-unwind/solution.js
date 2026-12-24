export function topProducts(limit) {
  return [
    { $match: { status: { $in: ['paid', 'shipped'] } } },
    { $unwind: '$items' },
    { $group: { _id: '$items.sku', units: { $sum: '$items.qty' } } },
    { $sort: { units: -1, _id: 1 } },
    { $limit: limit },
    { $project: { _id: 0, sku: '$_id', units: 1 } },
  ];
}
