return Post.aggregate([
  { $match: { tags: 'sql' } },
  { $lookup: { from: 'comments', localField: '_id', foreignField: 'post', as: 'comments' } },
  { $project: { _id: 0, title: 1, comments: { $size: '$comments' } } },
  { $sort: { comments: -1, title: 1 } },
]);
