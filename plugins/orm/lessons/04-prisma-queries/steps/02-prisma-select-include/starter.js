// This works, but it over-fetches: every post column and the whole author row.
// TODO: replace include with a select that returns ONLY title, author.name and _count.comments
return prisma.post.findMany({
  where: { published: true },
  orderBy: { id: 'asc' },
  include: { author: true },
});
