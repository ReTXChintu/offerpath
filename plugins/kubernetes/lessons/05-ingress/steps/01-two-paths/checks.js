const app = (name) => `
apiVersion: apps/v1
kind: Deployment
metadata: { name: ${name} }
spec:
  replicas: 2
  selector: { matchLabels: { app: ${name} } }
  template:
    metadata: { labels: { app: ${name} } }
    spec: { containers: [{ name: ${name}, image: ghcr.io/acme/${name}:1, ports: [{ name: http, containerPort: 3000 }] }] }
---
apiVersion: v1
kind: Service
metadata: { name: ${name} }
spec: { selector: { app: ${name} }, ports: [{ name: http, port: 80, targetPort: 3000 }] }
---`;

export default async function check(ctx, t) {
  const any = ctx.app({ routes: { '*': 200 } });
  const c = ctx.cluster({ images: { 'ghcr.io/acme/api:1': any, 'ghcr.io/acme/web:1': any }, ingressClasses: { traefik: {}, internal: {} } });
  ctx.given(c, `${app('api')}${app('web')}\napiVersion: v1\nkind: Secret\nmetadata: { name: shop-tls }\ntype: kubernetes.io/tls\nstringData: { tls.crt: certificate, tls.key: key }`);
  if (!ctx.apply(c)) return;
  const i = ctx.need('Ingress');
  if (!i) return;
  c.run(20_000);
  t.equal(i.object.spec.ingressClassName, 'traefik', 'The class is traefik');
  const lines = [];
  const ask = (path, want, label) => {
    const url = `http://shop.example.com${path}`;
    const r = c.network.fetch(url);
    lines.push(`${path.padEnd(18)}${r.pod ? `200 from ${r.service}` : `${r.status} (${r.detail})`}`);
    t.ok(r.pod && r.service === want, label, r.pod ? `${path} went to ${r.service}.` : `${path} answered ${r.status}: ${r.detail}.`);
  };
  ask('/', 'web', 'The front page goes to web');
  ask('/products/mug', 'web', 'Other pages go to web too');
  ask('/api/orders', 'api', '/api/orders goes to api');
  ask('/api', 'api', '/api itself goes to api');
  ask('/apidocs', 'web', '/apidocs is a page of web, not of the API');
  ctx.show('curl http://shop.example.com<path>', lines);
  t.equal(c.network.fetch('http://other.example.com/').status, 404, 'Other hosts get nothing', 'Requests for another host are routed too. Set the host in the rule.');
  const { tls } = c.network.fetch('https://shop.example.com/');
  t.ok(tls?.cert === 'shop-tls', 'HTTPS uses the certificate from shop-tls', `Browsers get the controller’s own certificate and warn: ${tls?.detail ?? 'the rules above don’t match yet'}.`);
}
