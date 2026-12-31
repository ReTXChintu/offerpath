export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule', 'PlanGuard');
  const { http } = await ctx.app(AppModule);
  const as = (plan, path) => http.get(path).set('x-plan', String(plan));
  t.status(await as(2, '/exports/csv'), 200, 'Plan 2 may export a CSV');
  t.status(await as(3, '/exports/csv'), 200, 'Plan 3 may too: it is "at least"');
  t.status(await as(1, '/exports/csv'), 403, 'Plan 1 may not');
  t.status(await as(2, '/exports/audit'), 403, 'The audit export needs plan 3');
  t.status(await as(1, '/exports/sample'), 200, 'The sample is open to plan 1', 'The method’s own @MinPlan replaces the controller’s.');
  t.status(await as(1, '/account'), 200, 'A route without @MinPlan is open to every signed-in user');
}
