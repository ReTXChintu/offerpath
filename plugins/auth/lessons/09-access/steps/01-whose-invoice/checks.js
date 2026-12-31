export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const rows = [
    { id: '1041', ownerId: 'u1', total: 120, paid: false, note: '', reference: 'A-7' },
    { id: '1042', ownerId: 'u2', total: 990, paid: false, note: 'private', reference: 'B-1' },
    { id: '1043', ownerId: 'u1', total: 40, paid: true, note: '', reference: 'A-8' },
  ];
  const match = (filter = {}) => rows.filter((r) => Object.entries(filter).every(([k, v]) => r[k] === v));
  const invoices = {
    find: async (filter) => structuredClone(match(filter)),
    findOne: async (filter) => structuredClone(match(filter)[0] ?? null),
    update: async (id, changes) => structuredClone(Object.assign(rows.find((r) => r.id === id), changes)),
  };
  const { http } = await ctx.serve(mod.createApp({ invoices, currentUser: async (req) => (req.headers['x-user'] ? { id: req.headers['x-user'] } : null) }));
  const as = (user, req) => req.set('x-user', user);
  const ids = (res) => (Array.isArray(res.body) ? res.body.map((r) => r.id).sort() : res.body);

  const own = await as('u1', http.get('/invoices/1041'));
  t.equal([own.status, own.body.total], [200, 120], 'The owner sees the invoice');
  const foreign = await as('u1', http.get('/invoices/1042'));
  const missing = await as('u1', http.get('/invoices/9999'));
  t.status(foreign, 404, 'Changing 1041 to 1042 in the address shows nothing', 'It shows the invoice of another user.');
  t.equal(foreign.body, missing.body, 'The answer is the same as for an invoice that doesn’t exist', 'The difference tells that the invoice exists.');
  t.equal(ids(await as('u1', http.get('/invoices'))), ['1041', '1043'], 'The list has only the caller’s invoices');
  t.equal(ids(await as('u1', http.get('/invoices?ownerId=u2'))).toString().includes('1042'), false, '?ownerId=u2 doesn’t open the other user’s list');

  t.status(await as('u1', http.patch('/invoices/1042').send({ note: 'hello' })), 404, 'A foreign invoice can’t be changed');
  t.equal(rows[1].note, 'private', 'And it hasn’t changed');
  const changed = await as('u1', http.patch('/invoices/1041').send({ note: 'call back', reference: 'A-9' }));
  t.equal([changed.status, changed.body.note, changed.body.reference], [200, 'call back', 'A-9'], 'The owner can change note and reference');
  await as('u1', http.patch('/invoices/1041').send({ note: 'thanks', paid: true, total: 0, ownerId: 'u2' }));
  const { note, paid, total, ownerId, reference } = rows[0];
  t.equal({ paid, total, ownerId }, { paid: false, total: 120, ownerId: 'u1' }, 'paid, total and ownerId in the body are ignored', 'The client could mark the invoice as paid.');
  t.equal([note, reference], ['thanks', 'A-9'], 'The allowed field is still saved, and a field that wasn’t sent stays');
  t.status(await http.get('/invoices/1041'), 401, 'Nobody signed in: 401');
}
