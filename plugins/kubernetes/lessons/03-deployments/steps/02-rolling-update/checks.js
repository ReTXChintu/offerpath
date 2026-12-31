export default async function check(ctx, t) {
  const from = 'ghcr.io/acme/orders:3.0.0';
  const to = 'ghcr.io/acme/orders:3.1.0';
  const app = ctx.app({ startMs: 6000, routes: { '/ready': 200, '/': 200 } });
  const c = ctx.cluster({ images: { [from]: app, [to]: app } });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'orders');
  if (!d) return;
  t.equal(d.object.spec.replicas, 4, 'It still has 4 replicas');
  c.run(40_000);
  if (!t.equal(c.pods({ app: 'orders' }).filter(c.isReady).length, 4, 'All 4 pods are ready before the release')) return;
  const probe = d.object.spec.template.spec.containers[0].readinessProbe;
  if (!t.ok(probe, 'The readiness probe is still there', 'Without a readiness probe a pod counts as ready the moment its process starts, and the update can’t protect you.')) return;

  const r = c.record({ app: 'orders' });
  if (!ctx.release(c, from, to)) return;
  c.run(5 * 60_000);
  const start = r.timeline[0].at;
  ctx.show('the release, second by second', ['TIME   READY   PODS', ...r.timeline.map((x) => `${`${Math.round((x.at - start) / 1000)}s`.padEnd(7)}${String(x.ready).padEnd(8)}${x.pods}`)]);
  t.ok(c.kubectl.rolloutStatus('orders').done, 'The release finishes', c.kubectl.rolloutStatus('orders').text);
  t.ok(r.minReady >= 4, 'At least 4 pods were ready at every moment', `At the worst moment only ${r.minReady} pods were ready${ctx.at(d.line(['spec', 'strategy', 'rollingUpdate', 'maxUnavailable']))}.`);
  t.ok(r.maxPods <= 5, 'There were never more than 5 pods', `There were ${r.maxPods} pods at once${ctx.at(d.line(['spec', 'strategy', 'rollingUpdate', 'maxSurge']))}, and the cluster has room for 5.`);
}
