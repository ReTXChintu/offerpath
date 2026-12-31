export default async function check(ctx, t) {
  const { AppModule, Metrics } = ctx.load('AppModule', 'Metrics');
  const { http, get } = await ctx.app(AppModule);
  const { timings } = get(Metrics);
  const slow = await http.get('/jobs/slow');
  t.equal(slow.body, { jobs: 3 }, 'The answer is unchanged');
  t.equal(timings.map((x) => x.name), ['JobsController.slow'], 'One entry, with the controller and method');
  t.ok(timings[0]?.ms >= 45, 'The time is the handler’s time', `The handler waits 60 ms, but ${Math.round(timings[0]?.ms)} ms was recorded. When does that line run?`);
  t.equal(timings[0]?.ok, true, 'A success is recorded as ok');
  timings.length = 0;
  const broken = await http.get('/jobs/broken');
  t.status(broken, 502, 'The error still reaches the client');
  t.equal(timings.map((x) => x.ok), [false], 'A failure is recorded once, as not ok');
  t.ok(timings[0]?.ms >= 20, 'A failure has its real time too', `The handler waits 30 ms before it throws, but ${Math.round(timings[0]?.ms ?? 0)} ms was recorded.`);
}
