export default async function check(ctx, t) {
  const want = { LOG_LEVEL: 'info', PAGE_SIZE: '50', SHOW_STOCK: 'true' };
  const images = { 'ghcr.io/acme/catalogue:1.8.0': ctx.app({ needsEnv: Object.keys(want) }) };
  const c = ctx.cluster({ images });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'catalogue');
  const cm = ctx.need('ConfigMap', 'catalogue-config');
  if (!d || !cm) return;
  t.equal({ ...cm.object.data }, want, 'The ConfigMap holds the three settings');
  c.run(30_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const [pod] = c.pods({ app: 'catalogue' });
  const s = pod?.status.containers[0];
  if (!t.ok(pod && c.isReady(pod), 'The pods run', `${s?.state.reason ?? 'No pod'}: ${s?.state.message ?? c.kubectl.logs(pod, { previous: true })[0] ?? ''}`)) return;
  t.equal(Object.fromEntries(Object.keys(want).map((k) => [k, s.env[k]])), want, 'The app sees all three settings');
  const spec = d.object.spec.template.spec.containers[0];
  t.ok((spec.envFrom ?? []).some((e) => e.configMapRef?.name === 'catalogue-config'), 'They are loaded with one envFrom', 'Load the whole ConfigMap with envFrom instead of one key at a time.');
  const left = (spec.env ?? []).filter((e) => e.name in want).map((e) => e.name);
  t.ok(!left.length, 'No setting is left in the Deployment', `${left.join(', ')} ${left.length === 1 ? 'is' : 'are'} still under env.`);
}
