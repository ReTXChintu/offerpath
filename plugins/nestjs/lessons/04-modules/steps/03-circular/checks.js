export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule', 'JobsService', 'CompaniesService');
  const { http } = await ctx.app(AppModule);
  t.pass('The app starts');
  t.equal((await http.get('/jobs/1')).body, { title: 'Backend developer', company: 'Acme Ltd' }, 'JobsService can use CompaniesService');
  t.equal((await http.get('/companies/acme')).body, { name: 'Acme Ltd', openJobs: 2 }, 'CompaniesService can use JobsService');
}
