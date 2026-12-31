export default async function check(ctx, t) {
  const image = 'ghcr.io/acme/orders-migrate:3.1.0';
  /** A cluster where the migration fails `fails` times, and each try takes `ms`. */
  const run = (fails, ms = 4000) => {
    let tries = 0;
    const c = ctx.cluster({ images: { [image]: { run: { ms, code: () => (tries++ < fails ? 1 : 0), log: () => (tries <= fails ? 'Error: connect ECONNREFUSED db:5432' : 'applied 3 migrations') } } } });
    return c;
  };
  const good = run(2);
  if (!ctx.apply(good)) return;
  const j = ctx.need('Job', 'migrate');
  if (!j) return;
  t.ok(!ctx.objects('Deployment').length, 'The Deployment is gone', 'The Deployment would still run the migration for ever.');
  good.run(5 * 60_000);
  ctx.show('kubectl get jobs,pods   # the first two tries failed', [...good.kubectl.get('Job'), '', ...good.kubectl.get('Pod')]);
  const pods = good.pods({ 'job-name': 'migrate' });
  const st = good.get('Job', 'migrate').status;
  t.ok(st.condition?.type === 'Complete', 'It gets through when the database is late', `The Job ended as ${st.condition?.type ?? 'still running'}: ${st.condition?.reason ?? ''}. Two failed tries should not be the end.`);
  t.ok(pods.length === 3, 'Every try has its own pod', `There were 3 tries and ${pods.length} pod${pods.length === 1 ? '' : 's'}: the logs of the failed tries are gone.`);

  const bad = run(99);
  ctx.apply(bad, { quiet: true });
  bad.run(60 * 60_000);
  const n = bad.pods({ 'job-name': 'migrate' }).length;
  t.ok(n === 4 && bad.get('Job', 'migrate').status.condition?.type === 'Failed', 'A migration that never works stops after 3 retries', `It was tried ${n} times. One try and 3 retries make 4.`);

  const slow = run(0, 3 * 3_600_000);
  ctx.apply(slow, { quiet: true });
  slow.run(4 * 60_000 + 50_000);
  const early = slow.get('Job', 'migrate').status.condition;
  slow.run(30_000);
  const end = slow.get('Job', 'migrate').status.condition;
  t.ok(!early && end?.reason === 'DeadlineExceeded', 'One that hangs is stopped after 5 minutes', early ? `It was already stopped before 5 minutes: ${early.reason}.` : 'A migration that hangs is still running after 5 minutes.');
}
