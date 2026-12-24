const agg = await prisma.post.aggregate({
  where: { published: true },
  _sum: { views: true },
  _count: { _all: true },
});
const totalViews = agg._sum.views;
const publishedCount = agg._count._all;

const groups = await prisma.post.groupBy({
  by: ['authorId'],
  where: { published: true },
  _sum: { views: true },
  _count: { _all: true },
  orderBy: { _sum: { views: 'desc' } },
});
const perAuthor = groups.map((g) => ({ authorId: g.authorId, posts: g._count._all, views: g._sum.views }));

const users = await prisma.user.findMany({
  select: { name: true, _count: { select: { comments: true } } },
});
const comments = Object.fromEntries(users.map((u) => [u.name, u._count.comments]));

return { totalViews, publishedCount, perAuthor, comments };
