const tags = await prisma.tag.findMany({
  // TODO: order by the number of posts (desc), take 2, select name + _count of posts
  orderBy: { name: 'asc' },
  take: 2,
});
return tags.map((t) => ({ name: t.name, posts: t._count?.posts }));
