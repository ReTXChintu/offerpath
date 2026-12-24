return prisma.post.findMany({
  where: { published: true },
  orderBy: { id: 'asc' },
  select: {
    title: true,
    author: { select: { name: true } },
    _count: { select: { comments: true } },
  },
});
