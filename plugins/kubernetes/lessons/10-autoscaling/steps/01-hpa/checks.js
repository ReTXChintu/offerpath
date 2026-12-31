export default async function check(ctx, t) {
  const c = ctx.cluster({ images: { 'ghcr.io/acme/api:1.4.0': ctx.app({ idleCpu: '0m', cpuPerRequestMs: 10, routes: { '/': 200, '/health/ready': 200 } }) }, nodes: [{ name: 'node-1', cpu: '4' }, { name: 'node-2', cpu: '4' }] });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'api');
  const h = ctx.need('HorizontalPodAutoscaler', 'api');
  if (!d || !h) return;
  ctx.given(c, 'apiVersion: v1\nkind: Service\nmetadata: { name: api }\nspec: { selector: { app: api }, ports: [{ port: 80, targetPort: 3000 }] }');
  c.run(5 * 60_000);
  const show = (when) => ctx.show(`kubectl get hpa   # ${when}`, c.kubectl.get('HorizontalPodAutoscaler'));
  const replicas = () => c.get('Deployment', 'api').spec.replicas;
  const problem = c.kubectl.eventsOf(c.get('HorizontalPodAutoscaler', 'api')).filter((e) => e.type === 'Warning').at(-1);
  show('at night');
  t.ok(!problem, 'The HPA can read the CPU utilization', problem && `${problem.reason}: ${problem.message}`);
  t.equal(ctx.quantity.cpuOf(d.object.spec.template.spec.containers[0].resources.requests.cpu), 250, 'The container requests 250m of CPU', 'Set the CPU request of the container to 250m.');
  t.equal(replicas(), 2, 'At night there are 2 replicas');
  if (problem) return;

  const load = c.network.load({ service: 'api', rps: 140 }); // 1.4 cores
  c.run(5 * 60_000);
  show('at midday');
  const use = c.pods({ app: 'api' }).filter(c.isReady).map((p) => c.kubelet.usage(p, 'cpu') / 2.5);
  const mean = use.reduce((a, b) => a + b, 0) / use.length;
  t.ok(replicas() === 8 && mean <= 77, 'At midday 8 replicas share the 1.4 cores, near 70% each', `There are ${replicas()} replicas at ${Math.round(mean)}% of their request. 1.4 cores at 70% of 250m need 8.`);
  load.rps = 600;
  c.run(5 * 60_000);
  t.equal(replicas(), 10, 'It never goes over 10 replicas');
  load.rps = 0;
  c.run(4 * 60_000);
  const early = replicas();
  c.run(10 * 60_000);
  show('late at night');
  t.ok(early > 2 && replicas() === 2, 'When the load is gone it goes back to 2, after a few minutes', `4 minutes later there were ${early} replicas, and 14 minutes later ${replicas()}.`);
}
