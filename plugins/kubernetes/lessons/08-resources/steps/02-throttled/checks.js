export default async function check(ctx, t) {
  const { cpuOf } = ctx.quantity;
  const c = ctx.cluster({ images: { 'ghcr.io/acme/search:4.0.0': ctx.app({ memory: '180Mi', requestMs: 50, idleCpu: '10m', cpuPerRequestMs: 11, routes: { '/': 200, '/health/live': { status: 200, ms: 250 } } }) } });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'search');
  if (!d) return;
  ctx.given(c, 'apiVersion: v1\nkind: Service\nmetadata: { name: search }\nspec: { selector: { app: search }, ports: [{ port: 80, targetPort: 3000 }] }');
  c.run(30_000);
  const quiet = c.network.get('http://search/', 'default');
  c.network.load({ service: 'search', rps: 80 }); // 80 × 11 ms over 2 pods: 440m each
  c.run(5000);
  const busy = c.network.get('http://search/', 'default');
  const pods = c.pods({ app: 'search' });
  const use = pods.map((p) => c.kubelet.usage(p, 'cpu'));
  ctx.show('kubectl top pods   # at lunchtime', ['NAME                      CPU(cores)', ...pods.map((p, i) => `${p.metadata.name.padEnd(26)}${use[i]}m`)]);
  ctx.show('one request', [`at night:     ${Math.round(quiet.ms)} ms`, `at lunchtime: ${Math.round(busy.ms)} ms`]);
  c.run(20 * 60_000);
  ctx.show('kubectl get pods   # 20 minutes later', c.kubectl.get('Pod'));
  const line = (k) => ctx.at(d.line(['spec', 'template', 'spec', 'containers', 0, 'resources', k, 'cpu']));
  const { requests, limits } = d.object.spec.template.spec.containers[0].resources;
  t.ok(busy.ms < 100, 'At lunchtime it answers in under 100 ms', `A request takes ${Math.round(busy.ms)} ms. The pod needs about 450m of CPU and may use ${limits.cpu}${line('limits')}.`);
  const restarts = pods.reduce((n, p) => n + p.status.containers[0].restarts, 0);
  t.equal(restarts, 0, 'No pod is restarted', `The pods were restarted ${restarts} times: ${c.kubectl.eventsOf(pods[0]).find((e) => e.reason === 'Unhealthy')?.message}`);
  t.ok(d.object.spec.template.spec.containers[0].livenessProbe, 'The liveness probe is still there', 'The probe is only the messenger. Keep it.');
  const request = cpuOf(requests.cpu);
  t.ok(d.raw.spec.template.spec.containers[0].resources?.requests?.cpu !== undefined && request >= 400 && request <= 1000, 'The CPU request says what a pod needs at lunchtime', `The scheduler plans with ${requests.cpu ?? 'nothing'}, and a pod needs about 450m${line('requests')}.`);
  t.ok(requests.memory === '200Mi' && limits.memory === '256Mi', 'The memory settings are unchanged');
}
