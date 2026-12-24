await sequelize.transaction(async (t) => {
  const neha = await User.create({ email: 'neha@example.com', name: 'Neha', city: 'Pune' }, { transaction: t });
  await Profile.create({ bio: 'New here', userId: neha.id }, { transaction: t });
});

let failed = null;
try {
  await sequelize.transaction(async (t) => {
    await User.create({ email: 'om@example.com', name: 'Om', city: 'Delhi' }, { transaction: t });
    await User.create({ email: 'asha@example.com', name: 'Asha 2', city: 'Pune' }, { transaction: t });
  });
} catch (e) {
  failed = e.name; // SequelizeUniqueConstraintError
}

const rows = await User.findAll({ where: { city: 'Pune' }, attributes: ['name'], raw: true, order: [['id', 'ASC']] });
return { failed, puneNames: rows.map((r) => r.name) };
