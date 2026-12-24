// 1. TODO: increment views of post 2
const views = null;

// 2. TODO: upsert tag 'graphql' two times (a loop is fine)
const tagCount = await prisma.tag.count();

// 3. TODO: deleteMany unpublished posts
const deletedDrafts = 0;

// 4. TODO: delete comment 7
const deletedComment = null;

return { views, tagCount, deletedDrafts, deletedComment };
