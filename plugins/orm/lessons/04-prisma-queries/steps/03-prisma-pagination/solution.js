const base = {
  where: { published: true },
  orderBy: [{ views: 'desc' }, { id: 'asc' }],
  select: { id: true, title: true },
};

const offset = (await prisma.post.findMany({ ...base, skip: 2, take: 2 })).map((p) => p.title);

const cursor = (await prisma.post.findMany({ ...base, cursor: { id: 5 }, skip: 1, take: 2 })).map((p) => p.title);

return { offset, cursor };
