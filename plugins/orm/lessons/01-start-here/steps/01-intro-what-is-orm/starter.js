// 1. The ORM way
const users = await prisma.user.findMany({
  // TODO: where city is 'Pune', select only name, order by name
});
const withOrm = []; // TODO: turn users into an array of names

// 2. The raw SQL way (a tagged template: values become safe parameters)
const city = 'Pune';
const rows = []; // TODO: await prisma.$queryRaw`SELECT name FROM User WHERE city = ${city} ORDER BY name`
const withSql = rows.map((r) => r.name);

return { withOrm, withSql };
