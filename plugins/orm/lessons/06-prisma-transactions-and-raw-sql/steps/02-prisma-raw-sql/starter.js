async function findByCity(city) {
  // DANGER: the user's input becomes part of the SQL text
  // TODO: use a tagged template: prisma.$queryRaw`... WHERE city = ${city} ...`
  const rows = await prisma.$queryRawUnsafe(
    "SELECT name FROM User WHERE city = '" + city + "' ORDER BY id"
  );
  return rows.map((r) => r.name);
}

const normal = await findByCity('Pune');
const hacked = await findByCity("Pune' OR '1'='1");
return { normal, hacked };
