const SERVICE = `
apiVersion: v1
kind: Service
metadata: { name: orders }
spec: { selector: { app: orders }, ports: [{ port: 80, targetPort: 3000 }] }`;

export default async function check(ctx, t) {
  const from = 'ghcr.io/acme/orders:3.0.0';
  const to = 'ghcr.io/acme/orders:3.1.0';
  const app = ctx.app({ startMs: 5000, routes: { '/': 200, '/health/ready': (a) => (a.up('postgres') ? 200 : 503) } });
  // Stopping pods is a later lesson: here the network learns about a leaving pod at once.
  const c = ctx.cluster({ images: { [from]: app, [to]: app }, endpointsLagMs: 0 });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'orders');
  if (!d) return;
  ctx.given(c, SERVICE);
  c.run(60_000);
  const pods = () => c.pods({ app: 'orders' });
  if (!t.equal(pods().filter(c.isReady).length, 3, '3 pods are ready after a minute', `Not all pods got ready. ${c.kubectl.eventsOf(pods()[0]).filter((e) => e.type === 'Warning').at(-1)?.message ?? ''}`)) return;
  if (!t.ok(d.object.spec.template.spec.containers[0].readinessProbe, 'The container has a readiness probe', 'Add a readinessProbe to the container.')) return;

  const traffic = c.network.traffic({ url: 'http://orders/', from: 'default', rps: 20 });
  if (!ctx.release(c, from, to)) return;
  c.run(3 * 60_000);
  ctx.show('20 requests a second during the release', [`${traffic.sent} sent, ${traffic.ok} answered, ${traffic.failed} failed`, ...Object.entries(traffic.errors).map(([k, n]) => `  ${n} × ${k}`)]);
  t.ok(c.kubectl.rolloutStatus('orders').done, 'The release finishes', c.kubectl.rolloutStatus('orders').text);
  t.ok(traffic.failed === 0, 'No request fails during the release', `${traffic.failed} of ${traffic.sent} requests failed: ${Object.keys(traffic.errors).join(', ')}.`);

  c.kubelet.setDown('postgres');
  c.run(60_000);
  t.equal(c.network.endpoints('orders').length, 0, 'With the database away, no pod takes requests', 'The probe still passes while the app can’t work. Ask the endpoint that checks it.');
  c.kubelet.setDown('postgres', false);
  c.run(60_000);
  t.equal(c.network.endpoints('orders').length, 3, 'They come back by themselves');
}
