export default async function check(ctx, t) {
  const c = ctx.cluster({ images: { 'postgres:17-alpine': ctx.app({ port: 5432, startMs: 3000, needsEnv: ['PGDATA', 'POSTGRES_HOST_AUTH_METHOD'], log: ['database system is ready to accept connections'] }) } });
  if (!ctx.apply(c)) return;
  const s = ctx.need('StatefulSet', 'db');
  if (!s) return;
  if (!t.ok(!ctx.objects('Deployment').length, 'The Deployment is gone', 'Two databases would run side by side. Replace the Deployment.')) return;
  c.run(30_000);
  ctx.show('kubectl get pods,pvc', [...c.kubectl.get('Pod'), '', ...c.kubectl.get('PersistentVolumeClaim')]);
  const pod = c.get('Pod', 'db-0');
  if (!t.ok(pod && c.isReady(pod), 'The pod db-0 runs', pod?.status.unschedulable ?? pod?.status.containers[0]?.state.message ?? 'There is no ready pod db-0.')) return;
  t.equal(s.object.spec.replicas, 1, 'It has one replica');

  const row = '/var/lib/postgresql/data/pgdata/orders';
  c.kubelet.write(pod, row, '1 order: mug');
  c.remove(pod);
  c.run(60_000);
  const again = c.get('Pod', 'db-0');
  t.ok(again && again !== pod && c.kubelet.read(again, row) === '1 order: mug', 'After the pod is replaced, the order is still there', 'The new pod started with an empty data folder. Is the claim mounted at /var/lib/postgresql/data?');

  const claim = c.get('PersistentVolumeClaim', 'data-db-0');
  t.ok(claim?.spec.resources.requests.storage === '5Gi' && claim.spec.accessModes.includes('ReadWriteOnce'), 'Its own claim data-db-0 has 5Gi, ReadWriteOnce', claim ? `The claim asks for ${claim.spec.resources.requests.storage}, ${claim.spec.accessModes.join(', ')}.` : 'There is no claim data-db-0. Use a claim template named data.');

  const svc = c.get('Service', 'db');
  t.ok(svc?.spec.clusterIP === 'None', 'The Service db is headless', svc ? 'It has a cluster address. A headless Service has none.' : 'There is no Service db.');
  t.equal(s.object.spec.serviceName ?? null, 'db', 'The StatefulSet names it as its service');
  const r = c.network.get('postgres://db-0.db:5432', 'default');
  t.ok(r.pod === again, 'Clients reach the pod as db-0.db', `${r.error}: ${r.detail}`);
}
