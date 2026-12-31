export default async function check(ctx, t) {
  const { AppModule, AuditLog } = ctx.load('AppModule', 'AuditLog');
  const { http, get } = await ctx.app(AppModule);
  const log = get(AuditLog);
  const res = await http.get('/jobs').set('x-user', 'asha');
  t.equal(res.body, ['Backend developer'], 'GET /jobs still answers the jobs');
  t.equal(log.lines.slice(), ['asha JobsController.findAll'], 'The line has the user, the controller and the method');
  log.lines.length = 0;
  t.status(await http.get('/jobs'), 403, 'Without a user the guard refuses');
  t.equal(log.lines.slice(), [], 'A refused request is not in the log');
  log.lines.length = 0;
  await http.get('/jobs/missing').set('x-user', 'asha');
  t.equal(log.lines.slice(), [], 'A request that failed is not in the log', `The handler threw, but the log has ${JSON.stringify(log.lines)}. Write the line after the handler has finished.`);
}
