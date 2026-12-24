export function bestRated() {
  return [
    {
      $lookup: { from: 'products', localField: 'productId', foreignField: '_id', as: 'product' },
    },
    { $group: { _id: '$productId', avgStars: { $avg: '$stars' }, reviews: { $sum: 1 } } },
    { $sort: { avgStars: -1 } },
    { $limit: 5 },
  ];
}
