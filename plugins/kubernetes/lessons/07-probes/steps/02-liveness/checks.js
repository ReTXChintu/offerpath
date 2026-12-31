export default async function check(ctx, t) {
  let hung = null; // the name of a pod whose process is stuck
  const alive = (answer) => (a) => (hung && a.pod === hung.pod && a.now - a.sinceStart < hung.since ? { status: 200, ms: 60_000 } : answer(a));
  const db = alive((a) => (a.up('postgres') ? 200 : 503));
  const c = ctx.cluster({ images: { 'ghcr.io/acme/payments:2.3.0': ctx.app({ routes: { '/': db, '/health': db, '/health/ready': db, '/health/live': alive(() => 200) } }) } });
  if (!ctx.apply(c)) return;
  if (!ctx.need('Deployment', 'payments')) return;
  ctx.given(c, 'apiVersion: v1\nkind: Service\nmetadata: { name: payments }\nspec: { selector: { app: payments }, ports: [{ port: 80, targetPort: 3000 }] }');
  const pods = () => c.pods({ app: 'payments' });
  const restarts = () => pods().reduce((n, p) => n + p.status.containers[0].restarts, 0);
  c.run(60_000);
  if (!t.equal(pods().filter(c.isReady).length, 3, 'All 3 pods are ready', `Not all pods got ready. ${c.kubectl.eventsOf(pods()[0]).filter((e) => e.type === 'Warning').at(-1)?.message ?? ''}`)) return;

  c.kubelet.setDown('postgres');
  c.run(5 * 60_000);
  ctx.show('kubectl get pods   # after 5 minutes without the database', c.kubectl.get('Pod'));
  t.equal(restarts(), 0, 'The database outage restarts no pod', `The pods were restarted ${restarts()} times. A restart doesn’t bring the database back.`);
  t.equal(c.network.endpoints('payments').length, 0, 'During the outage the pods get no traffic', 'Pods that can’t reach the database still take requests. Which probe decides about traffic?');
  c.kubelet.setDown('postgres', false);
  c.run(30_000);
  t.equal(c.network.endpoints('payments').length, 3, 'Half a minute after the database is back, all 3 take traffic again', `Only ${c.network.endpoints('payments').length} of 3 pods are back.`);

  const before = restarts();
  hung = { pod: pods()[0].metadata.name, since: c.now() };
  c.run(3 * 60_000);
  const stuck = c.get('Pod', hung.pod);
  ctx.show(`kubectl describe pod ${hung.pod}   # its process hung 3 minutes ago`, c.kubectl.describePod(stuck).slice(-7));
  t.ok(restarts() > before && c.isReady(stuck), 'A process that hangs is restarted, and works again', 'A pod whose process answers nothing any more stayed like that. That is what a liveness probe is for.');
}
