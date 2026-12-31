export default async function check(ctx, t) {
  const c = ctx.cluster({ images: { 'ghcr.io/acme/orders:3.0.0': ctx.app({ routes: { '/ready': 200, '/': 200 } }) } });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'orders');
  const s = ctx.need('Service', 'orders');
  if (!d || !s) return;
  const labels = d.object.spec.template.metadata.labels;
  t.ok(labels.app === 'orders-api' && labels.tier === 'backend', 'The Deployment is unchanged', 'Leave the pods’ labels alone (app: orders-api, tier: backend). Other things may select them too; fix the Service.');
  c.run(30_000);
  ctx.show('kubectl get pods --show-labels', [`${c.kubectl.get('Pod')[0]}   LABELS`, ...c.pods().map((p, i) => `${c.kubectl.get('Pod')[i + 1]}     ${Object.entries(p.metadata.labels).filter(([k]) => k !== 'pod-template-hash').map((x) => x.join('=')).join(',')}`)]);
  ctx.show('kubectl describe service orders', [`Selector:    ${Object.entries(s.object.spec.selector ?? {}).map((x) => x.join('=')).join(',') || '<none>'}`, ...(s.object.spec.ports ?? []).flatMap((p) => [`Port:        ${p.port}/TCP`, `TargetPort:  ${p.targetPort}/TCP`]), `Endpoints:   ${c.kubectl.endpoints('orders')}`]);
  const list = c.network.endpoints('orders');
  if (!t.equal(list.length, 2, 'The Service has 2 endpoints', `The Service has no endpoints: no ready pod has all the labels of its selector${ctx.at(s.line(['spec', 'selector']))}.`)) return;
  const r = c.network.get('http://orders/', 'default');
  t.ok(r.status === 200, 'http://orders answers', `${r.error}: ${r.detail}${ctx.at(s.line(['spec', 'ports']))}.`);
  const seen = new Set([0, 1, 2, 3].map(() => c.network.get('http://orders/', 'default').pod?.metadata.name));
  t.equal(seen.size, 2, 'Requests are spread over both pods');
}
