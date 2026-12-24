// TODO 1: create the compound index { tags: 1, views: -1 }

// TODO 2: add .lean() so you get plain objects, not Mongoose documents
const posts = await Post.find({ tags: 'sql', published: true })
  .select('title views')
  .sort({ views: -1 });

// TODO 3: run the same query with .explain() and look for 'IXSCAN'
const usedIndex = false;

return { posts, usedIndex };
