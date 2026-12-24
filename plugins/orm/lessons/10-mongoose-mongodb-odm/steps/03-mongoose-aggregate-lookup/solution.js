return Post.aggregate([
  { $match: { published: true } },
  { $group: { _id: '$author', totalViews: { $sum: '$views' }, posts: { $sum: 1 } } },
  { $sort: { totalViews: -1 } },
  { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
  { $unwind: '$user' },
  { $project: { _id: 0, name: '$user.name', totalViews: 1, posts: 1 } },
]);
