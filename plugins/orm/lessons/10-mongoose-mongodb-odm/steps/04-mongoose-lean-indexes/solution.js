await Post.collection.createIndex({ tags: 1, views: -1 });

const query = { tags: 'sql', published: true };
const posts = await Post.find(query)
  .select('title views')
  .sort({ views: -1 })
  .lean(); // plain objects, no hydration

const plan = await Post.find(query).sort({ views: -1 }).explain('queryPlanner');
const usedIndex = JSON.stringify(plan).includes('IXSCAN');

return { posts, usedIndex };
