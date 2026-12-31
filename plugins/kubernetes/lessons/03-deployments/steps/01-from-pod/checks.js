export default async function check(ctx, t) {
  const c = ctx.cluster({ images: { 'ghcr.io/acme/api:1.4.0': ctx.app() } });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'api');
  if (!d) return;
  t.ok(!ctx.objects('Pod').length, 'The bare pod is gone', 'Remove the Pod from the file: the Deployment creates its pods from the template.');
  c.run(30_000);
  ctx.show('kubectl get deployment,replicaset,pod', [...c.kubectl.get('Deployment'), '', ...c.kubectl.get('ReplicaSet'), '', ...c.kubectl.get('Pod', { wide: true })]);
  const ready = () => c.pods({ app: 'api' }).filter(c.isReady).length;
  if (!t.equal(ready(), 3, '3 pods with the label app: api are ready')) return;
  t.ok(c.pods().every((p) => p.spec.containers.some((x) => x.image === 'ghcr.io/acme/api:1.4.0' && (x.ports ?? []).some((q) => q.containerPort === 3000))), 'They run the same image, on port 3000', 'Keep the image ghcr.io/acme/api:1.4.0 and its containerPort 3000.');

  const [first] = c.pods({ app: 'api' });
  c.remove(first);
  c.run(40_000);
  t.ok(ready() === 3 && !c.pods().includes(first), 'A deleted pod is replaced by a new one', `${ready()} pods are ready after one was deleted.`);

  const node = c.pods({ app: 'api' })[0].status.nodeName;
  c.killNode(node);
  c.run(10 * 60_000);
  ctx.show(`kubectl get pods -o wide   # 10 minutes after ${node} died`, c.kubectl.get('Pod', { wide: true }));
  t.equal(ready(), 3, 'After a node dies there are 3 ready pods again');
}
