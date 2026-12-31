export default async function check(ctx, t) {
  const { memoryOf } = ctx.quantity;
  const MiB = 2 ** 20;
  const c = ctx.cluster({ images: { 'ghcr.io/acme/images:2.0.0': ctx.app({ memory: '300Mi', memoryAtMs: 20_000 }) } });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'images');
  if (!d) return;
  c.run(10 * 60_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const pods = c.pods({ app: 'images' });
  const s = pods[0].status.containers[0];
  if (s.last) ctx.show(`kubectl describe pod ${pods[0].metadata.name}`, c.kubectl.describePod(pods[0]).slice(8, 26));
  t.ok(pods.length === 2 && pods.every((p) => c.isReady(p) && !p.status.containers[0].restarts), 'No container is killed any more', s.last ? `Restarted ${s.restarts} times. Last end: ${s.last.reason}, exit code ${s.last.exitCode}.` : pods.find((p) => p.status.unschedulable)?.status.unschedulable ?? 'The pods aren’t ready.');
  const { requests, limits } = d.object.spec.template.spec.containers[0].resources;
  const line = (k) => ctx.at(d.line(['spec', 'template', 'spec', 'containers', 0, 'resources', k, 'memory']));
  const limit = limits.memory === undefined ? Infinity : memoryOf(limits.memory);
  if (t.ok(limit <= 512 * MiB, 'There is a memory limit of at most 512Mi', limits.memory === undefined ? 'There is no memory limit: a leak could take the whole node.' : `The limit is ${limits.memory}${line('limits')}.`))
    t.ok(limit >= 360 * MiB, 'The limit leaves at least 20% above the normal use', `The app normally uses 300Mi, and the limit is ${limits.memory}${line('limits')}.`);
  const request = memoryOf(requests.memory);
  t.ok(request >= 300 * MiB, 'The request covers the normal use', `The scheduler plans with ${requests.memory ?? 'nothing'} per pod, but each one uses 300Mi${line('requests')}.`);
  t.equal(requests.cpu, '100m', 'The CPU request is unchanged');
}
