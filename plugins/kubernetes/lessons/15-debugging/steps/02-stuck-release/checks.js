export default async function check(ctx, t) {
  const app = ctx.app({ memory: '200Mi', routes: { '/': 200, '/health/ready': 200 } });
  const c = ctx.cluster({ images: { 'ghcr.io/acme/invoices:4.0.0': app, 'ghcr.io/acme/invoices:4.0.1': app, 'ghcr.io/acme/invoices:4.1.0': app } });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'invoices');
  const s = ctx.need('Service', 'invoices');
  if (!d || !s) return;
  c.run(3 * 60_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const pods = c.pods({ app: 'invoices' });
  const bad = pods.find((p) => !c.isReady(p)) ?? null;
  if (bad) ctx.show(`kubectl describe pod ${bad.metadata.name}`, c.kubectl.events(bad));
  const first = bad?.status.containers[0];
  const at = (path) => ctx.at(d.line(['spec', 'template', 'spec', 'containers', 0, ...path]));
  if (!t.ok(!bad?.status.unschedulable, 'The pods get a node', bad?.status.unschedulable)) return;
  if (!t.ok(!/^(ErrImagePull|ImagePullBackOff)$/.test(first?.state.reason ?? ''), 'The image can be pulled', `${first?.state.message}${at(['image'])}`)) return;
  if (!t.ok(!bad && pods.length === 2, 'Both pods are ready', c.kubectl.eventsOf(bad ?? pods[0]).filter((e) => e.type === 'Warning').at(-1)?.message ?? 'There are not 2 pods.')) return;
  const r = c.network.get('http://invoices/', 'default');
  ctx.show('curl http://invoices/', r.error ? `curl: ${r.error} (${r.detail})` : `HTTP ${r.status}`);
  t.ok(r.status === 200, 'http://invoices answers', `${r.error}: ${r.detail}${ctx.at(s.line(['spec', 'ports', 0]))}.`);
  const spec = d.object.spec.template.spec.containers[0];
  t.equal(spec.image, 'ghcr.io/acme/invoices:4.1.0', 'It is version 4.1.0');
  t.ok(spec.readinessProbe, 'The readiness probe is still there', 'Fix the probe instead of removing it.');
  const { cpuOf, memoryOf } = ctx.quantity;
  t.ok(cpuOf(spec.resources.requests.cpu) === 200 && memoryOf(spec.resources.requests.memory) === 256 * 2 ** 20, 'It asks for 200m of CPU and 256Mi of memory', `It asks for ${spec.resources.requests.cpu ?? 'no'} CPU and ${spec.resources.requests.memory ?? 'no'} memory.`);
}
