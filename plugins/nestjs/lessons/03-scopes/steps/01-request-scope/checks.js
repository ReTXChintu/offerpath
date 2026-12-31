export default async function check(ctx, t) {
  const { ReportModule, Catalogue } = ctx.load('ReportModule', 'Catalogue');
  const { http } = await ctx.app(ReportModule);
  const one = await http.get('/report').set('x-user', 'meera');
  t.equal(one.body, { for: 'meera', jobs: 42 }, 'One request gets its own name');
  const names = ['asha', 'ravi', 'john'];
  const all = await Promise.all(names.map((n) => http.get('/report').set('x-user', n)));
  t.equal(
    all.map((r) => r.body.for),
    names,
    'Three requests at the same time each get their own name',
    `asha, ravi and john asked together and were answered: ${all.map((r) => r.body.for).join(', ')}. They still share one CurrentUser.`,
  );
  t.equal(Catalogue.built, 1, 'Catalogue is still built once', `Catalogue was built ${Catalogue.built} times. Only CurrentUser needs the request scope.`);
}
