export default async function check(ctx, t) {
  const nodes = [{ name: 'node-1', labels: { disk: 'ssd' } }, { name: 'node-2', labels: { disk: 'hdd' } }, { name: 'node-3', labels: { disk: 'ssd' } }];
  const c = ctx.cluster({ images: { 'ghcr.io/acme/reports:1.2.0': ctx.app() }, nodes });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'reports');
  if (!d) return;
  c.run(30_000);
  ctx.show('kubectl get nodes -L disk', ['NAME     STATUS   CPU   DISK', ...nodes.map((n) => `${n.name}   Ready    2     ${n.labels.disk}`)]);
  ctx.show('kubectl get pods -o wide', c.kubectl.get('Pod', { wide: true }));
  const pods = c.pods({ app: 'reports' });
  const pending = pods.find((p) => p.status.unschedulable);
  if (pending) ctx.show(`kubectl describe pod ${pending.metadata.name}`, c.kubectl.events(pending));
  t.ok(pods.length === 2 && pods.every(c.isReady), 'Both pods run', pods.length === 2 ? ctx.why(c, pods.find((p) => !c.isReady(p)) ?? pods[0]) : `There are ${pods.length} pods.`);
  t.ok(pods.every((p) => ['node-1', 'node-3'].includes(p.status.nodeName)), 'They run on nodes with an SSD', pending ? 'A pod has no node yet.' : `A pod runs on ${pods.find((p) => p.status.nodeName === 'node-2')?.status.nodeName}, which has a hard disk. Keep a node selector.`);
  const cpu = ctx.quantity.cpuOf(d.object.spec.template.spec.containers[0].resources.requests.cpu);
  t.ok(cpu >= 300 && cpu <= 600, 'Each pod asks for about 400m of CPU', `It asks for ${ctx.quantity.formatCpu(cpu)} CPU${ctx.at(d.line(['spec', 'template', 'spec', 'containers', 0, 'resources', 'requests', 'cpu']))}. A plain number counts whole cores.`);
}
