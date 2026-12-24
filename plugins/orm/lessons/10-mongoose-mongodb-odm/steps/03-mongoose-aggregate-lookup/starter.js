return Post.aggregate([
  { $match: { published: true } },
  // TODO: $group by '$author' -> totalViews: { $sum: '$views' }, posts: { $sum: 1 }
  // TODO: $sort by totalViews, highest first
  // TODO: $lookup from 'users' (localField '_id', foreignField '_id', as 'user')
  // TODO: $unwind '$user'
  // TODO: $project { _id: 0, name: '$user.name', totalViews: 1, posts: 1 }
]);
