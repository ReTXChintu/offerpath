export default async function check(ctx, t) {
  const images = { 'ghcr.io/acme/thumbnails:2.2.0': ctx.app() };
  const on = (nodes, first) => {
    const c = ctx.cluster({ images, nodes });
    if (!ctx.apply(c, { quiet: !first })) return null;
    c.run(30_000);
    return c;
  };
  const spot = { name: 'spot-1', labels: { pool: 'spot' }, taints: [{ key: 'spot', value: 'true', effect: 'NoSchedule' }] };
  const c = on([{ name: 'node-1', cpu: '16', memory: '64Gi' }, spot], true);
  if (!c || !ctx.need('Deployment', 'thumbnails')) return;
  ctx.show('kubectl get pods -o wide', c.kubectl.get('Pod', { wide: true }));
  const [pod] = c.pods({ app: 'thumbnails' });
  t.ok(pod.status.nodeName === 'spot-1', 'With both kinds of nodes it chooses the spot node', pod.status.unschedulable ?? `It runs on ${pod.status.nodeName}, although a spot node is free.`);
  const none = on([{ name: 'node-1' }]).pods({ app: 'thumbnails' })[0];
  t.ok(none.status.nodeName === 'node-1', 'Without a spot node it runs on a normal one', `It is Pending: ${none.status.unschedulable} A node selector is a condition, not a preference.`);
}
