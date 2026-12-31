const MiB = 2 ** 20;

export default async function check(ctx, t) {
  let hung = null;
  const live = (answer) => (a) => (hung && a.pod === hung.pod && a.now - a.sinceStart < hung.since ? { status: 200, ms: 60_000 } : answer(a));
  const app = ctx.app({ startMs: 8000, memory: '180Mi', user: 'node', needsEnv: ['DATABASE_URL', 'LOG_LEVEL', 'PAGE_SIZE'], routes: { '/': 200, '/health/live': live(() => 200), '/health/ready': live((a) => (a.up('db') ? 200 : 503)) } });
  const c = ctx.cluster({ images: { 'ghcr.io/acme/shop-api:2.0.0': app, 'ghcr.io/acme/shop-api:latest': app } });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'shop-api');
  if (!d) return;
  const pod = d.object.spec.template.spec;
  const spec = pod.containers[0];
  const at = (...path) => ctx.at(d.line(['spec', 'template', 'spec', 'containers', 0, ...path]));
  c.run(5 * 60_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const pods = () => c.pods({ app: 'shop-api' });
  const s = pods()[0].status.containers[0];
  if (!t.ok(pods().every((p) => c.isReady(p) && !p.status.containers[0].restarts), 'The pods run and stay up', s?.state.message ?? (s?.last ? `The container ended: ${s.last.reason}, exit code ${s.last.exitCode}. ${c.kubectl.logs(pods()[0], { previous: true })[0] ?? ''}` : c.kubectl.eventsOf(pods()[0]).filter((e) => e.type === 'Warning').at(-1)?.message ?? 'Not all pods are ready.'))) {
    ctx.show('kubectl describe pod', c.kubectl.events(pods()[0]));
    return;
  }
  t.equal(spec.image, 'ghcr.io/acme/shop-api:2.0.0', 'The image has a fixed tag, 2.0.0');
  t.equal(pods().length, 3, 'There are 3 replicas');

  c.kubelet.setDown('db');
  c.run(5 * 60_000);
  const during = { ready: pods().filter(c.isReady).length, restarts: pods().reduce((n, p) => n + p.status.containers[0].restarts, 0) };
  c.kubelet.setDown('db', false);
  c.run(5 * 60_000);
  t.equal(during.ready, 0, 'Without the database, no pod is ready', 'The pods still count as ready. Add a readiness probe on the endpoint that checks the database.');
  t.equal(during.restarts, 0, 'And none is restarted', `They were restarted ${during.restarts} times. The liveness probe asks about the database.`);
  hung = { pod: pods()[0].metadata.name, since: c.now() };
  c.run(5 * 60_000);
  t.ok(c.get('Pod', hung.pod).status.containers[0].restarts > during.restarts, 'A process that hangs is restarted', 'A hung process stayed as it was. Add a liveness probe.');

  const { cpuOf, memoryOf } = ctx.quantity;
  const { requests, limits } = spec.resources;
  t.ok(d.raw.spec.template.spec.containers[0].resources?.requests?.memory !== undefined && memoryOf(requests.memory) >= 180 * MiB, 'The memory request covers the normal use', `The request is ${requests.memory ?? 'missing'}, and the app uses 180Mi${at('resources')}.`);
  t.ok(limits.memory !== undefined && memoryOf(limits.memory) >= 216 * MiB && memoryOf(limits.memory) <= 512 * MiB, 'The memory limit leaves room, up to 512Mi', `The limit is ${limits.memory ?? 'missing'}. It should be between 216Mi and 512Mi.`);
  t.equal(cpuOf(requests.cpu), 100, 'The CPU request is 100m');
  t.ok(limits.cpu === undefined || cpuOf(limits.cpu) >= 200, 'No tight CPU limit slows it down', `The limit is ${limits.cpu}.`);
  const sc = { ...pod.securityContext, ...spec.securityContext };
  t.ok(sc.runAsNonRoot === true && sc.runAsUser === 1000, 'It can’t run as root', sc.runAsNonRoot ? 'Set the user id to 1000.' : 'Set runAsNonRoot and the user id in a security context.');
}
