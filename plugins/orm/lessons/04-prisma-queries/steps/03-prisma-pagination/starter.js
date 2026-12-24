const base = {
  where: { published: true },
  orderBy: [{ views: 'desc' }, { id: 'asc' }],
  select: { id: true, title: true },
};

// TODO: this is page 1. Make it page 2 with skip.
const offset = (await prisma.post.findMany({ ...base, take: 2 })).map((p) => p.title);

// TODO: page 2 with cursor: { id: 5 } (and skip the cursor row)
const cursor = [];

return { offset, cursor };
