export default async function check(ctx, t) {
  const image = 'ghcr.io/acme/search:4.0.0';
  /** A cluster whose pods need `startMs`, and hang for good `hangMs` after the start (once). */
  const run = (startMs, hangMs) => {
    const hung = (a) => hangMs && a.sinceStart >= hangMs && a.now - a.sinceStart < c.firstStart + 5000;
    const c = ctx.cluster({ images: { [image]: ctx.app({ startMs, routes: { '/': 200, '/health/live': (a) => (hung(a) ? { status: 200, ms: 60_000 } : 200) } }) } });
    c.firstStart = c.now() + 2500;
    return c;
  };
  const slow = run(90_000);
  if (!ctx.apply(slow)) return;
  const d = ctx.need('Deployment', 'search');
  if (!d) return;
  slow.run(4 * 60_000);
  ctx.show('kubectl get pods   # a slow start, after 4 minutes', slow.kubectl.get('Pod'));
  const restarts = (c) => c.pods({ app: 'search' }).reduce((n, p) => n + p.status.containers[0].restarts, 0);
  const w = slow.kubectl.eventsOf(slow.pods({ app: 'search' })[0]).filter((e) => e.reason === 'Killing').at(-1)?.message;
  t.ok(restarts(slow) === 0 && slow.pods({ app: 'search' }).every(slow.isReady), 'A start of 90 seconds is left in peace', `The pods were restarted ${restarts(slow)} times${w ? `: ${w}` : ''}.`);

  const longest = run(110_000);
  ctx.apply(longest, { quiet: true });
  longest.run(4 * 60_000);
  t.equal(restarts(longest), 0, 'So is one of almost 2 minutes');

  const never = run(24 * 3_600_000);
  ctx.apply(never, { quiet: true });
  never.run(15 * 60_000);
  t.ok(restarts(never) > 0, 'An app that never gets up is restarted some day', 'Nothing notices an app that never finishes starting.');

  const quick = run(10_000, 30_000);
  ctx.apply(quick, { quiet: true });
  let at = null;
  const t0 = quick.now();
  quick.run(10 * 60_000, () => {
    if (restarts(quick) > 0) at ??= quick.now();
    return at !== null;
  });
  const took = at ? Math.round((at - t0) / 1000 - 32) : null;
  t.ok(at !== null && took <= 45, 'After a fast start, a hung process is still restarted soon', at === null ? 'A process that hung after 30 seconds was never restarted. Keep the liveness probe.' : `A process that hung 30 seconds after its start was only restarted ${took} seconds later. Is the liveness probe still waiting, or slower than before?`);
}
