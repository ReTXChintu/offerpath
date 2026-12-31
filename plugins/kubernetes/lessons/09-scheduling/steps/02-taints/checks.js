const taint = { key: 'dedicated', value: 'gpu', effect: 'NoSchedule' };
const gpu = (name, more = {}) => ({ name, labels: { hardware: 'gpu' }, taints: [taint], ...more });

export default async function check(ctx, t) {
  const images = { 'ghcr.io/acme/trainer:0.9.0': ctx.app() };
  const on = (nodes, first) => {
    const c = ctx.cluster({ images, nodes });
    if (!ctx.apply(c, { quiet: !first })) return null;
    c.run(30_000);
    return c;
  };
  const c = on([{ name: 'node-1', cpu: '8' }, { name: 'node-2', cpu: '8' }, gpu('gpu-1')], true);
  if (!c || !ctx.need('Deployment', 'trainer')) return;
  ctx.show('kubectl get pods -o wide', c.kubectl.get('Pod', { wide: true }));
  const [pod] = c.pods({ app: 'trainer' });
  t.ok(pod?.status.nodeName === 'gpu-1', 'The trainer runs on gpu-1', pod?.status.unschedulable ?? `It runs on ${pod?.status.nodeName}: a toleration only allows gpu-1, it doesn’t ask for it.`);

  const without = on([{ name: 'node-1' }, { name: 'node-2' }]);
  t.ok(!without.pods({ app: 'trainer' })[0].status.nodeName, 'Without a GPU node it waits, instead of running elsewhere', `With gpu-1 away it started on ${without.pods({ app: 'trainer' })[0].status.nodeName}.`);

  const broken = on([gpu('gpu-1', { taints: [taint, { key: 'maintenance', value: 'true', effect: 'NoSchedule' }] })]);
  t.ok(!broken.pods({ app: 'trainer' })[0].status.nodeName, 'Another taint still keeps it off', 'The pod tolerates every taint, also one that marks a node as broken. Name the key of the taint.');
}
