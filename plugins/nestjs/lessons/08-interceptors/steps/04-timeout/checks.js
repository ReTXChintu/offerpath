export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule');
  const { http } = await ctx.app(AppModule);
  t.equal((await http.get('/jobs/fast')).body, { ok: true }, 'A fast handler answers as before');
  const start = performance.now();
  const slow = await http.get('/jobs/slow');
  const ms = performance.now() - start;
  t.status(slow, 408, 'A slow handler is answered with 408', slow.status === 500 ? 'A TimeoutError that nobody translates is a 500.' : undefined);
  t.ok(ms < 450, 'The client did not wait for the handler', `The answer took ${Math.round(ms)} ms; the limit is 100 ms.`);
  const missing = await http.get('/jobs/missing');
  t.status(missing, 404, 'Another error stays what it was');
  t.equal(missing.body.message, 'No such job', 'With its own message');
}
