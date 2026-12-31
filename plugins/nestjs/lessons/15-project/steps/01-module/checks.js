export default async function check(ctx, t) {
  const { ApplicationsModule, ApplicationsRepository } = ctx.load('ApplicationsModule', 'ApplicationsRepository');
  const { http } = await ctx.app(ApplicationsModule);
  const post = (body) => http.post('/applications').send(body);
  const first = await post({ company: 'Acme', role: 'Backend developer' });
  if (!t.status(first, 201, 'POST /applications creates one')) return;
  t.equal(first.body, { id: '1', company: 'Acme', role: 'Backend developer', status: 'saved' }, 'It starts as saved, with the id "1"');
  t.equal((await post({ company: 'Globex', role: 'Tech lead' })).body?.id, '2', 'The next one has the id "2"');
  t.equal((await http.get('/applications')).body?.map?.((a) => a.id), ['1', '2'], 'GET /applications lists both');
  t.status(await post({ company: 'Acme', role: 'X' }), 400, 'A role of one character is refused');
  t.status(await post({ role: 'Tech lead' }), 400, 'A missing company is refused');
  t.status(await post({ company: 'Acme', role: 'Tech lead', status: 'offer' }), 400, 'An unknown property is refused', 'A client that sends its own status should get a 400.');
  t.status(await http.get('/applications?status=dreaming'), 400, 'An unknown status in the query is refused');

  const items = [
    { id: 'a', company: 'Acme', role: 'QA', status: 'applied' },
    { id: 'b', company: 'Acme', role: 'Dev', status: 'saved' },
  ];
  const other = await ctx.app(ApplicationsModule, {
    quiet: true,
    override: (b) =>
      b.overrideProvider(ApplicationsRepository).useValue({ findAll: async () => items, save: async (a) => void items.push(a) }),
  });
  t.equal((await other.http.get('/applications?status=applied')).body?.map?.((a) => a.id), ['a'], '?status=applied lists only those');
  await other.http.post('/applications').send({ company: 'Initech', role: 'Developer' });
  t.equal(items.length, 3, 'The service saves through the injected repository', 'The check bound another ApplicationsRepository, but the new application was not saved in it.');
}
