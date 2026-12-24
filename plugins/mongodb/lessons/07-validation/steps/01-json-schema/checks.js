export default async function check(ctx, t) {
  const mod = await ctx.load(['createEmployees']);
  await ctx.call('createEmployees runs', () => mod.createEmployees(ctx.db));
  const employees = ctx.db.collection('employees');
  const good = { name: 'Meera', email: 'meera@example.com', salary: 90000, role: 'dev' };
  const ok = await ctx.attempt(() => employees.insertOne({ ...good }));
  t.ok(!ok.error, 'A valid employee is saved', `A valid employee was rejected: ${ok.message}`);
  const ok2 = await ctx.attempt(() => employees.insertOne({ name: 'Kabir', email: 'k@example.com', salary: 0 }));
  t.ok(!ok2.error, 'Salary 0 and no role are fine', `It was rejected: ${ok2.message}`);
  const bad = [
    ['no email', { name: 'A', salary: 10 }],
    ['an empty name', { name: '', email: 'a@example.com', salary: 10 }],
    ['an email without @', { name: 'A', email: 'nope', salary: 10 }],
    ['a negative salary', { name: 'A', email: 'a@example.com', salary: -5 }],
    ['salary as text', { name: 'A', email: 'a@example.com', salary: '100' }],
    ['no salary', { name: 'A', email: 'a@example.com' }],
    ['an unknown role', { name: 'A', email: 'a@example.com', salary: 10, role: 'ceo' }],
  ];
  for (const [what, doc] of bad) {
    const r = await ctx.attempt(() => employees.insertOne(doc));
    t.ok(r.error && r.error.code === 121, `An employee with ${what} is rejected`, r.error ? `It failed, but not by validation: ${r.message}` : `An employee with ${what} was saved. Add that rule to the $jsonSchema.`);
  }
  const upd = await ctx.attempt(() => employees.updateOne({ name: 'Meera' }, { $set: { salary: -1 } }));
  t.ok(upd.error && upd.error.code === 121, 'An update that breaks a rule is rejected too', 'Setting salary to -1 with an update was allowed.');
}
