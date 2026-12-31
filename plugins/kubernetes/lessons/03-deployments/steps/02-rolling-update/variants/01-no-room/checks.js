export default async function check(ctx, t) {
  const from = 'ghcr.io/acme/orders:3.0.0';
  const to = 'ghcr.io/acme/orders:3.1.0';
  const app = ctx.app({ startMs: 6000, routes: { '/ready': 200, '/': 200 } });
  const c = ctx.cluster({ images: { [from]: app, [to]: app }, nodes: [{ name: 'node-1', cpu: '1' }, { name: 'node-2', cpu: '1' }] });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'orders');
  if (!d) return;
  const spec = d.object.spec.template.spec.containers[0];
  t.ok(d.object.spec.replicas === 4 && spec.resources.requests.cpu === '500m' && spec.readinessProbe, 'Replicas, CPU request and probe are unchanged', 'Only change the strategy: 4 replicas, a request of 500m CPU, and the readiness probe stay.');
  c.run(40_000);
  if (!t.equal(c.pods({ app: 'orders' }).filter(c.isReady).length, 4, 'All 4 pods are ready before the release')) return;

  const r = c.record({ app: 'orders' });
  if (!ctx.release(c, from, to)) return;
  c.run(5 * 60_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const pending = c.pods({ app: 'orders' }).find((p) => p.status.unschedulable);
  t.ok(c.kubectl.rolloutStatus('orders').done, 'The release finishes', `${c.kubectl.rolloutStatus('orders').text}${pending ? ` The new pod is Pending: ${pending.status.unschedulable}` : ''}`);
  t.ok(r.maxPods <= 4, 'There were never more than 4 pods', `There were ${r.maxPods} pods at once.`);
  t.ok(r.minReady >= 3, 'At least 3 pods were ready at every moment', `At the worst moment only ${r.minReady} pods were ready.`);
}
