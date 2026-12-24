const posts = await prisma.post.findMany({
  orderBy: { id: 'asc' },
  select: { title: true, author: { select: { name: true } } },
});
return posts.map((p) => ({ title: p.title, author: p.author.name }));
