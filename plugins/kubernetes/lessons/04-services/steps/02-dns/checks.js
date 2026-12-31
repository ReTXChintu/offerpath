const side = (name, ns, port) => `
apiVersion: apps/v1
kind: Deployment
metadata: { name: ${name}, namespace: ${ns} }
spec:
  selector: { matchLabels: { app: ${name} } }
  template:
    metadata: { labels: { app: ${name} } }
    spec: { containers: [{ name: ${name}, image: ghcr.io/acme/${name}:1, ports: [{ containerPort: ${port} }] }] }
---
apiVersion: v1
kind: Service
metadata: { name: ${name}, namespace: ${ns} }
spec: { selector: { app: ${name} }, ports: [{ port: 80, targetPort: ${port} }] }
---`;

export default async function check(ctx, t) {
  const c = ctx.cluster({
    namespace: 'shop',
    images: {
      'ghcr.io/acme/web:5.2.0': ctx.app(),
      'ghcr.io/acme/cart:1': ctx.app({ port: 3001 }),
      'ghcr.io/acme/orders:1': ctx.app({ port: 3000 }),
    },
  });
  ctx.given(c, `apiVersion: v1\nkind: Namespace\nmetadata: { name: sales }\n---${side('cart', 'shop', 3001)}${side('orders', 'sales', 3000)}`);
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'web');
  if (!d) return;
  t.equal(d.object.metadata.namespace, 'shop', 'web still runs in the namespace shop');
  c.run(30_000);
  ctx.show('kubectl get services -A', ['NAMESPACE   NAME     TYPE        PORT(S)', 'shop        cart     ClusterIP   80/TCP', 'sales       orders   ClusterIP   80/TCP']);
  const [pod] = c.pods({ app: 'web' });
  if (!pod?.status.containers[0]?.env) return t.fail('web runs', 'The web pod did not start.');
  const { env } = pod.status.containers[0];
  for (const [name, service] of [['CART_URL', 'cart'], ['ORDERS_URL', 'orders']]) {
    const url = env[name];
    if (!url) {
      t.fail(`${name} is set`, `Keep the variable ${name}.`);
      continue;
    }
    let r;
    try {
      r = c.network.get(url, pod);
    } catch {
      r = { error: 'Invalid URL', detail: `"${url}" is not a URL. Start it with http://` };
    }
    ctx.show(`kubectl exec deploy/web -- curl -sS ${url}`, r.error ? `curl: ${r.error} (${r.detail})` : `HTTP ${r.status} from ${r.pod?.metadata.name ?? 'somewhere else'}`);
    const right = r.pod?.metadata.labels.app === service;
    t.ok(right, `web reaches ${service}`, r.error ? `${url} fails with ${r.error}: ${r.detail}.` : `${url} doesn’t reach ${service}.`);
    if (right) t.ok(!/^https?:\/\/\d+\.\d+\.\d+\.\d+/.test(url), `${name} uses a name, not an address`, 'An IP address is another one tomorrow. Use the DNS name.');
  }
}
