export default async function check(ctx, t) {
  const { AppModule, AUDIT_LOG, MemoryAuditLog } = ctx.load('AppModule', 'AUDIT_LOG', 'MemoryAuditLog');
  const { http, get } = await ctx.app(AppModule);
  t.pass('The app starts');
  t.status(await http.post('/orders'), 201, 'POST /orders works');
  t.equal((await http.get('/audit')).body, ['order created'], 'GET /audit shows what the order wrote', 'The order wrote into another log: Nest made two instances.');
  t.ok(get(AUDIT_LOG) === get(MemoryAuditLog), 'Both tokens give one instance', 'Ask for AUDIT_LOG and for MemoryAuditLog, and you get two different objects.');
}
