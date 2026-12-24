async function findByCity(city) {
  const rows = await prisma.$queryRaw`SELECT name FROM User WHERE city = ${city} ORDER BY id`;
  return rows.map((r) => r.name);
}

const normal = await findByCity('Pune');
const hacked = await findByCity("Pune' OR '1'='1");
return { normal, hacked };
