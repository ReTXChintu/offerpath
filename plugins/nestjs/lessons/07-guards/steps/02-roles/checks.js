export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule', 'RolesGuard');
  const { http } = await ctx.app(AppModule);
  const as = (method, path, role) => http[method](path).set({ 'x-user': 'asha', 'x-role': role });
  t.status(await as('delete', '/jobs/1', 'admin'), 200, 'An admin may delete a job');
  t.status(await as('delete', '/jobs/1', 'recruiter'), 403, 'A recruiter may not', 'The controller says @Roles(["admin"]), and the method has no roles of its own.');
  t.status(await as('get', '/jobs/stats', 'recruiter'), 200, 'A recruiter may see the stats', 'The method’s own @Roles replaces the controller’s.');
  t.status(await as('get', '/jobs/stats', 'admin'), 200, 'An admin may see the stats too');
  t.status(await as('get', '/jobs/stats', 'candidate'), 403, 'A candidate may not see the stats');
  t.status(await as('get', '/profile', 'candidate'), 200, 'A route without @Roles is open to every signed-in user');
  t.status(await http.delete('/jobs/1'), 401, 'Without a user it is still a 401');
}
