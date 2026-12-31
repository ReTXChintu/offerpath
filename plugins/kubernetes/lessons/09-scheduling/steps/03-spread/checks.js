const ZONE = 'topology.kubernetes.io/zone';

export default async function check(ctx, t) {
  const c = ctx.cluster({
    images: { 'ghcr.io/acme/checkout:6.1.0': ctx.app({ routes: { '/': 200, '/health/ready': 200 } }) },
    // Zone a has two big empty nodes, so pods would rather go there.
    nodes: [
      { name: 'a-1', cpu: '32', memory: '128Gi', labels: { [ZONE]: 'a' } },
      { name: 'a-2', cpu: '32', memory: '128Gi', labels: { [ZONE]: 'a' } },
      { name: 'b-1', cpu: '1', memory: '2Gi', labels: { [ZONE]: 'b' } },
      { name: 'b-2', cpu: '1', memory: '2Gi', labels: { [ZONE]: 'b' } },
      { name: 'c-1', cpu: '1', memory: '2Gi', labels: { [ZONE]: 'c' } },
      { name: 'c-2', cpu: '1', memory: '2Gi', labels: { [ZONE]: 'c' } },
    ],
  });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'checkout');
  if (!d) return;
  c.run(40_000);
  ctx.show('kubectl get pods -o wide   # the node’s name starts with its zone', c.kubectl.get('Pod', { wide: true }));
  const pods = () => c.pods({ app: 'checkout' });
  const ready = () => pods().filter(c.isReady).length;
  if (!t.equal(ready(), 3, 'All 3 pods are ready', pods().find((p) => p.status.unschedulable)?.status.unschedulable)) return;
  const zones = pods().map((p) => p.status.nodeName[0]).sort();
  t.equal(zones, ['a', 'b', 'c'], 'Every zone has one pod', `The pods are in the zones ${zones.join(', ')}.`);
  const terms = d.object.spec.template.spec;
  const hard = (terms.topologySpreadConstraints ?? []).some((x) => x.topologyKey === ZONE && x.whenUnsatisfiable === 'DoNotSchedule' && x.maxSkew === 1) ||
    (terms.affinity?.podAntiAffinity?.requiredDuringSchedulingIgnoredDuringExecution ?? []).some((x) => x.topologyKey === ZONE);
  t.ok(hard, 'It is a rule, not a wish', 'The pods may still end up together when that suits the scheduler better. Make the constraint strict, for zones.');

  const pdb = ctx.need('PodDisruptionBudget', 'checkout');
  if (!pdb) return;
  const r = c.record({ app: 'checkout' });
  const node = pods()[0].status.nodeName;
  const drained = c.drain(node, { timeoutMs: 5 * 60_000 });
  ctx.show(`kubectl drain ${node}`, drained.log.slice(0, 6));
  t.ok(drained.done, 'A node can be drained for maintenance', `The drain hangs: ${drained.log.at(-1)}`);
  c.run(2 * 60_000);
  t.ok(r.minReady >= 2, 'At least 2 pods stay ready meanwhile', `Only ${r.minReady} pods were ready.`);
  // All at once: would the budget stop somebody who drains two zones together?
  const [x, y] = [...new Set(pods().map((p) => p.status.nodeName))];
  r.stop();
  const again = c.record({ app: 'checkout' });
  for (const n of [x, y]) c.nodes.find((q) => q.name === n).cordoned = true;
  c.drain(x, { timeoutMs: 1 });
  const second = c.drain(y, { timeoutMs: 1 });
  t.ok(again.minReady >= 2 && !second.done, 'The budget stops a second drain that comes too early', 'Two nodes drained at the same time took two pods away. The budget covers other pods, or allows too much.');
}
