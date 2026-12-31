export default async function check(ctx, t) {
  const image = 'ghcr.io/acme/api:1.4.0';
  const c = ctx.cluster({ images: { [image]: ctx.app({ needsEnv: ['PORT'], memory: '60Mi' }) } });
  if (!ctx.apply(c)) return;
  if (!ctx.need('Pod', 'api')) return;
  c.run(30_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const pod = c.get('Pod', 'api');
  t.equal(pod.metadata.labels.app, 'api', 'It has the label app: api');
  t.equal(pod.spec.containers[0].image, image, `It runs ${image}`);
  const s = pod.status.containers[0];
  if (!t.ok(c.isReady(pod), 'The pod is running', `The container is ${s.state.reason ?? 'not ready'}: ${s.state.message ?? c.kubectl.logs(pod, { previous: true }).join(' ')}`)) return;
  t.equal(s.env.PORT, '3000', 'The app gets PORT=3000');
  t.ok((pod.spec.containers[0].ports ?? []).some((p) => p.containerPort === 3000), 'Port 3000 is documented', 'Keep containerPort 3000 in the ports list.');
}
