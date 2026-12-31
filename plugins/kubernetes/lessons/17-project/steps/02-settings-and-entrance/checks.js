export default async function check(ctx, t) {
  const want = { LOG_LEVEL: 'info', PAGE_SIZE: '50', DATABASE_URL: 'postgres://shop:mug-4-you@db.shop.internal:5432/shop' };
  const app = ctx.app({ startMs: 8000, memory: '180Mi', user: 'node', needsEnv: Object.keys(want), routes: { '*': 200 }, boot: (a) => (a.env.DATABASE_URL === want.DATABASE_URL ? null : { code: 1, log: 'error: password authentication failed for user "shop"' }) });
  const c = ctx.cluster({ images: { 'ghcr.io/acme/shop-api:2.0.0': app } });
  ctx.given(c, 'apiVersion: v1\nkind: Secret\nmetadata: { name: shop-api-tls }\ntype: kubernetes.io/tls\nstringData: { tls.crt: certificate, tls.key: key }');
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'shop-api');
  const [cm, secret, svc, ing] = ['ConfigMap', 'Secret', 'Service', 'Ingress'].map((k) => ctx.need(k, 'shop-api'));
  if (!d || !cm || !secret || !svc || !ing) return;
  c.run(60_000);
  ctx.show('kubectl get pods,services,ingress', [...c.kubectl.get('Pod'), '', ...c.kubectl.get('Service'), '', ...c.kubectl.get('Ingress')]);
  const pods = c.pods({ app: 'shop-api' });
  const s = pods[0]?.status.containers[0];
  if (!t.ok(pods.length === 3 && pods.every(c.isReady), 'The 3 pods run', s?.state.message ?? c.kubectl.logs(pods[0], { previous: true })[0] ?? 'Not all pods are ready.')) return;
  t.equal(Object.fromEntries(Object.keys(want).map((k) => [k, s.env[k]])), want, 'The app gets its three settings');
  t.ok(cm.object.data?.LOG_LEVEL === 'info' && cm.object.data?.PAGE_SIZE === '50' && !JSON.stringify(cm.raw).includes('postgres://'), 'The ConfigMap holds the two harmless ones', 'LOG_LEVEL and PAGE_SIZE belong in the ConfigMap, and the connection string doesn’t.');
  t.ok(secret.object.data?.DATABASE_URL !== undefined, 'The Secret holds the connection string', 'The Secret needs the key DATABASE_URL.');
  const text = JSON.stringify(d.raw);
  t.ok(!text.includes('mug-4-you') && !/"value":"(info|50)"/.test(text), 'The Deployment has no values of its own', 'A value is still written in the Deployment.');
  t.equal(c.network.endpoints('shop-api').length, 3, 'The Service has 3 endpoints');
  t.equal(svc.object.spec.type, 'ClusterIP', 'The Service is only reachable inside the cluster', `The type is ${svc.object.spec.type}. The Ingress is the way in.`);
  const r = c.network.fetch('https://api.shop.example.com/products/mug');
  t.ok(r.pod, 'https://api.shop.example.com/products/mug answers', `HTTP ${r.status}: ${r.detail}.`);
  t.ok(r.tls?.cert === 'shop-api-tls', 'With the certificate from shop-api-tls', r.tls?.detail ?? 'The rules don’t match yet.');
}
