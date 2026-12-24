const order = { orderBy: { id: 'asc' } };
const names = (rows) => rows.map((r) => r.name);

const a = (await prisma.post.findMany({
  where: { /* TODO: OR: [...] */ }, ...order,
})).map((p) => p.title);

const b = names(await prisma.user.findMany({ where: { /* TODO: city in [...] */ }, ...order }));
const c = []; // TODO: posts: { some: { tags: { some: ... } } }
const d = []; // TODO: posts: { none: {} }
const e = []; // TODO: posts: { every: ... }

return { a, b, c, d, e };
