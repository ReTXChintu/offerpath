export default async function check(ctx, t) {
  const app = ctx.app({ routes: { '/ready': 200, '/': 200 } });
  const c = ctx.cluster({ images: { 'ghcr.io/acme/orders:3.0.0': app, 'ghcr.io/acme/payments:1.0.0': app } });
  ctx.given(c, `
apiVersion: apps/v1
kind: Deployment
metadata: { name: payments }
spec:
  replicas: 2
  selector: { matchLabels: { app: payments } }
  template:
    metadata: { labels: { app: payments, tier: backend } }
    spec: { containers: [{ name: payments, image: ghcr.io/acme/payments:1.0.0, ports: [{ name: api-http, containerPort: 3000 }] }] }`);
  if (!ctx.apply(c)) return;
  const s = ctx.need('Service', 'orders');
  if (!s || !ctx.need('Deployment', 'orders')) return;
  c.run(30_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const list = c.network.endpoints('orders');
  if (!t.ok(list.length > 0, 'The Service has endpoints', 'The selector matches no pod now.')) return;
  t.ok(list.length === 2 && list.every((p) => p.metadata.labels.app === 'orders-api'), 'Only the two orders pods are behind it', `Behind the Service: ${list.map((p) => p.metadata.name).join(', ')}${ctx.at(s.line(['spec', 'selector']))}.`);
  const r = c.network.get('http://orders/', 'default');
  t.ok(r.status === 200, 'http://orders answers', `${r.error}: no container port has the name ${JSON.stringify(s.raw.spec.ports?.[0]?.targetPort)}${ctx.at(s.line(['spec', 'ports', 0, 'targetPort']))}.`);
  t.equal(s.object.spec.ports.find((p) => p.port === 80)?.targetPort, 'api-http', 'targetPort uses the port’s name');
}
