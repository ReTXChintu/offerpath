const order = { orderBy: { id: 'asc' } };
const names = (rows) => rows.map((r) => r.name);

const a = (await prisma.post.findMany({
  where: { OR: [{ title: { contains: 'NestJS' } }, { views: { gte: 250 } }] },
  ...order,
})).map((p) => p.title);

const b = names(await prisma.user.findMany({ where: { city: { in: ['Pune', 'Mumbai'] } }, ...order }));
const c = names(await prisma.user.findMany({
  where: { posts: { some: { tags: { some: { name: 'sql' } } } } }, ...order,
}));
const d = names(await prisma.user.findMany({ where: { posts: { none: {} } }, ...order }));
const e = names(await prisma.user.findMany({ where: { posts: { every: { published: true } } }, ...order }));

return { a, b, c, d, e };
