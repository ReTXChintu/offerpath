const tags = await prisma.tag.findMany({
  orderBy: { posts: { _count: 'desc' } },
  take: 2,
  select: { name: true, _count: { select: { posts: true } } },
});
return tags.map((t) => ({ name: t.name, posts: t._count.posts }));
