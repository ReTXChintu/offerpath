export default async function check(ctx, t) {
  const { AppModule, Database, configure } = ctx.load('AppModule', 'Database', 'configure');
  const listening = process.listenerCount('SIGTERM');
  const { http, app, get } = await ctx.app(AppModule, { setup: configure });
  const db = get(Database);
  t.equal((await http.get('/jobs/count')).body, { count: 3 }, 'The first request finds a connected database');
  t.ok(
    process.listenerCount('SIGTERM') > listening,
    'Nest listens to SIGTERM',
    'A deploy sends SIGTERM, and nothing in this app would notice. What does configure have to turn on?',
  );

  const running = http.get('/jobs/report').then((r) => r);
  await ctx.sleep(150);
  t.equal(db.state === 'closed', false, 'The database is open while the app runs');
  await app.close();
  const res = await running;
  t.status(res, 200, 'A request that was running at shutdown still gets its answer', 'The database was closed while the request still needed it.');
  t.equal(db.state, 'closed', 'After the shutdown the database is closed');
}
