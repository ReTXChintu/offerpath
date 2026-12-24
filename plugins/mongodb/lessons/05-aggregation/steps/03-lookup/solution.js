export function bestRated() {
  return [
    { $group: { _id: '$productId', avg: { $avg: '$stars' }, reviews: { $sum: 1 } } },
    { $match: { reviews: { $gte: 8 } } },
    { $sort: { avg: -1, reviews: -1, _id: 1 } },
    { $limit: 5 },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $project: { _id: 0, name: '$product.name', avgStars: { $round: ['$avg', 2] }, reviews: 1 } },
  ];
}
