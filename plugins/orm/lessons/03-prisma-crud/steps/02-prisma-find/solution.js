const ravi = (await prisma.user.findUnique({ where: { email: 'ravi@example.com' } })).name;

const newestInDelhi = (await prisma.user.findFirst({
  where: { city: 'Delhi' },
  orderBy: { createdAt: 'desc' },
}))?.name;

const pune = (await prisma.user.findMany({
  where: { city: 'Pune' },
  orderBy: { id: 'asc' },
  select: { name: true },
})).map((u) => u.name);

const missing = await prisma.user.findUnique({ where: { email: 'nobody@example.com' } });

return { ravi, newestInDelhi, pune, missing };
