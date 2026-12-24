// 1. Neha + profile
// TODO: wrap in sequelize.transaction(async (t) => ...) and pass { transaction: t }
const neha = await User.create({ email: 'neha@example.com', name: 'Neha', city: 'Pune' });
await Profile.create({ bio: 'New here', userId: neha.id });

// 2. Om + duplicate Asha -> all or nothing
let failed = null;
try {
  // TODO: put both creates in ONE transaction
  await User.create({ email: 'om@example.com', name: 'Om', city: 'Delhi' });
  await User.create({ email: 'asha@example.com', name: 'Asha 2', city: 'Pune' });
} catch (e) {
  failed = e.name;
}

// 3. TODO: findAll Pune users, attributes ['name'], raw: true, order by id
const puneNames = [];
return { failed, puneNames };
