export default async function check(ctx, t) {
  const from = 'ghcr.io/acme/shop-api:2.0.0';
  const to = 'ghcr.io/acme/shop-api:2.1.0';
  const app = ctx.app({ startMs: 8000, memory: '180Mi', user: 'node', idleCpu: '10m', cpuPerRequestMs: 10, needsEnv: ['LOG_LEVEL', 'PAGE_SIZE', 'DATABASE_URL'], routes: { '/health/live': 200, '/health/ready': 200, '/report': { status: 200, ms: 8000 }, '*': { status: 200, ms: 60 } } });
  const c = ctx.cluster({ images: { [from]: app, [to]: app }, endpointsLagMs: 4000 });
  ctx.given(c, 'apiVersion: v1\nkind: Secret\nmetadata: { name: shop-api-tls }\ntype: kubernetes.io/tls\nstringData: { tls.crt: certificate, tls.key: key }');
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'shop-api');
  const hpa = ctx.need('HorizontalPodAutoscaler', 'shop-api');
  const pdb = ctx.need('PodDisruptionBudget', 'shop-api');
  if (!d || !hpa || !pdb) return;
  const pods = () => c.pods({ app: 'shop-api' });
  const ready = () => pods().filter(c.isReady).length;
  const replicas = () => c.get('Deployment', 'shop-api').spec.replicas;
  const load = c.network.load({ service: 'shop-api', rps: 10 });
  c.run(5 * 60_000);
  if (!t.equal(ready(), 3, 'In the morning 3 pods are ready', ready() === pods().length ? `${ready()} pods are ready.` : ctx.why(c, pods().find((p) => !c.isReady(p))))) return;

  // The release, with visitors.
  const url = 'https://api.shop.example.com';
  const pages = c.network.traffic({ url: `${url}/products`, rps: 20 });
  const reports = c.network.traffic({ url: `${url}/report`, rps: 1 });
  const r = c.record({ app: 'shop-api' });
  c.run(15_000);
  if (!ctx.release(c, from, to)) return;
  c.run(5 * 60_000);
  r.stop();
  pages.stop();
  reports.stop();
  c.run(20_000);
  const line = (name, x) => `${name.padEnd(14)}${x.sent} sent, ${x.failed} failed${Object.entries(x.errors).map(([k, n]) => ` · ${n} × ${k}`).join('')}`;
  ctx.show('the release', [line('GET /products', pages), line('GET /report', reports), `ready pods: at least ${r.minReady}, pods in all: at most ${r.maxPods}`]);
  t.ok(c.kubectl.rolloutStatus('shop-api').done, 'The release finishes', c.kubectl.rolloutStatus('shop-api').text);
  t.ok(r.minReady >= 3 && r.maxPods <= 4, 'It never loses a ready pod, and adds at most one', `There were at least ${r.minReady} ready pods and at most ${r.maxPods} pods.`);
  t.ok(pages.failed === 0, 'No page fails', `${pages.failed} requests failed: ${Object.keys(pages.errors).join(', ')}. New requests still reach a pod for a moment after it was told to stop.`);
  t.ok(reports.failed === 0, 'No slow report is cut off', `${reports.failed} reports failed: ${Object.keys(reports.errors).join(', ')}. Pause and slowest request together must fit into the grace period.`);
  const codes = c.history.map((p) => Object.values(p.gone.exits)[0]);
  t.ok(codes.length >= 3 && codes.every((x) => x === 0), 'Every old pod stops by itself', `Exit codes: ${codes.join(', ')}.`);

  // The peak.
  load.rps = 50; // 0.5 cores: 8 pods at about 70% of 100m
  c.run(6 * 60_000);
  ctx.show('kubectl get hpa   # at the peak', c.kubectl.get('HorizontalPodAutoscaler'));
  const problem = c.kubectl.eventsOf(c.get('HorizontalPodAutoscaler', 'shop-api')).filter((e) => e.type === 'Warning').at(-1);
  const peak = replicas();
  t.ok(peak >= 8 && peak <= 9, 'At the peak the HPA adds pods, up to 8 or 9', problem?.message ?? `There are ${peak} replicas for half a core of load. Is the target 70%?`);
  t.equal([hpa.object.spec.minReplicas, hpa.object.spec.maxReplicas], [3, 10], 'It stays between 3 and 10');
  t.ok(d.raw.spec.replicas === undefined, 'The Deployment leaves the number to the HPA', 'With replicas in the manifest, every deploy resets what the HPA decided. Remove the line.');
  load.rps = 10;
  c.run(15 * 60_000);
  t.equal(ready(), 3, 'In the evening there are 3 again');

  // The upgrade of the nodes: two at a time.
  const [x, y] = [...new Set(pods().map((p) => p.status.nodeName))];
  const night = c.record({ app: 'shop-api' });
  c.nodes.find((n) => n.name === y).cordoned = true;
  c.drain(x, { timeoutMs: 1 });
  const early = c.drain(y, { timeoutMs: 1 });
  c.nodes.find((n) => n.name === x).cordoned = false;
  const later = c.drain(y, { timeoutMs: 5 * 60_000 });
  t.ok(night.minReady >= 2 && !early.done, 'Two nodes drained together can’t take the service below 2 pods', `Only ${night.minReady} pods were ready.`);
  t.ok(later.done, 'The upgrade gets through in the end', later.log.at(-1));
}
