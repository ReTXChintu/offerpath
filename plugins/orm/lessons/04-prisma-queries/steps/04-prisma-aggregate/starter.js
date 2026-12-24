// TODO: prisma.post.aggregate(...)
const totalViews = 0;
const publishedCount = 0;

// TODO: prisma.post.groupBy(...)
const groups = [];
const perAuthor = groups.map((g) => ({ authorId: g.authorId, posts: g._count._all, views: g._sum.views }));

// TODO: users with _count of comments
const comments = {};

return { totalViews, publishedCount, perAuthor, comments };
