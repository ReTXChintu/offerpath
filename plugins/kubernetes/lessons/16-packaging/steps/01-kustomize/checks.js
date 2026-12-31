export default async function check(ctx, t) {
  const render = (dir) => {
    const r = ctx.kustomize(dir);
    if (!r.error) return r;
    t.fail(`kubectl kustomize ${dir}`, ctx.sentence(r.error));
    return null;
  };
  const base = render('base');
  if (!base) return;
  const find = (r, kind) => r.objects.find((o) => o.kind === kind);
  const b = find(base, 'Deployment');
  const bc = b?.spec.template.spec.containers[0];
  t.ok(b?.spec.replicas === 1 && bc.image === 'ghcr.io/acme/api:dev' && bc.resources.limits.memory === '256Mi' && find(base, 'ConfigMap')?.data.LOG_LEVEL === 'debug', 'The base is unchanged', 'Put the base back as it was: development uses it too.');

  const prod = render('overlays/prod');
  if (!prod) return;
  ctx.show('kubectl kustomize overlays/prod', prod.text.trimEnd().split('\n'));
  const c = ctx.cluster({ images: { 'ghcr.io/acme/api:1.4.0': ctx.app({ needsEnv: ['LOG_LEVEL', 'PAGE_SIZE'] }), 'ghcr.io/acme/api:dev': ctx.app() } });
  ctx.given(c, 'apiVersion: v1\nkind: Namespace\nmetadata: { name: prod }');
  if (!ctx.apply(c, { text: prod.text, label: 'kubectl apply -k overlays/prod' })) return;
  c.run(30_000);
  const d = find(prod, 'Deployment');
  const cm = find(prod, 'ConfigMap');
  t.ok(prod.objects.every((o) => o.metadata.namespace === 'prod'), 'Everything is in the namespace prod', `Not in prod: ${prod.objects.filter((o) => o.metadata.namespace !== 'prod').map((o) => o.kind).join(', ')}.`);
  const containers = d.spec.template.spec.containers;
  const api = containers.find((x) => x.name === 'api');
  t.equal(containers.length, 1, 'There is still one container', `There are ${containers.length}: ${containers.map((x) => x.name).join(', ')}. The patch must use the name of the container it changes.`);
  t.equal(api?.image, 'ghcr.io/acme/api:1.4.0', 'The image has the tag 1.4.0');
  t.equal(d.spec.replicas, 3, 'There are 3 replicas');
  t.equal({ ...cm.data }, { LOG_LEVEL: 'warn', PAGE_SIZE: '50' }, 'LOG_LEVEL is warn, and PAGE_SIZE is still there');
  t.equal([api?.resources?.requests?.memory, api?.resources?.limits?.memory], ['128Mi', '512Mi'], 'The memory limit is 512Mi, the request 128Mi');
  const pods = c.pods({ app: 'api' }, 'prod');
  t.ok(pods.length === 3 && pods.every((p) => c.isReady(p) && p.status.containers[0].env.LOG_LEVEL === 'warn'), 'The 3 pods run with the new setting', pods[0]?.status.containers[0]?.state.message ?? 'Not all pods are ready.');
}
