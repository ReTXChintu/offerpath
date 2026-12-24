return Post.find({ published: true })
  .select('title views author')
  .sort({ views: -1 })
  .limit(3)
  .populate('author', 'name'); // one extra query with $in, not one per post
