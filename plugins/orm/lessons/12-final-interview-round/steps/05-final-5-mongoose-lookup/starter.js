// TODO: add $lookup (from 'comments'), $project with $size, and $sort
return Post.aggregate([
  { $match: { tags: 'sql' } },
  { $project: { _id: 0, title: 1 } },
]);
