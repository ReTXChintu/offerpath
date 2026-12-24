const users = await prisma.user.findMany({
  where: { city: 'Pune' },
  select: { name: true },
  orderBy: { name: 'asc' },
});
const withOrm = users.map((u) => u.name);

const city = 'Pune';
const rows = await prisma.$queryRaw`SELECT name FROM User WHERE city = ${city} ORDER BY name`;
const withSql = rows.map((r) => r.name);

return { withOrm, withSql };
