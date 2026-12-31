const GIVEN = `
apiVersion: v1
kind: Namespace
metadata: { name: payments }
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata: { name: cluster-admin }
rules: [{ apiGroups: ["*"], resources: ["*"], verbs: ["*"] }]`;

export default async function check(ctx, t) {
  const c = ctx.cluster({ namespace: 'shop' });
  ctx.given(c, GIVEN);
  if (!ctx.apply(c)) return;
  const lines = [];
  const can = (verb, group, resource, namespace = 'shop') => {
    const yes = c.can({ serviceAccount: 'shop/ci', namespace, verb, group, resource });
    lines.push(`${`${verb} ${resource}`.padEnd(22)}-n ${namespace.padEnd(10)}${yes ? 'yes' : 'no'}`);
    return yes;
  };
  const READ = ['get', 'list', 'watch'];
  const missing = (verbs, group, resource) => verbs.filter((v) => !can(v, group, resource));
  const d = missing([...READ, 'patch'], 'apps', 'deployments');
  const p = missing(READ, '', 'pods');
  const roles = ctx.objects('Role');
  const wrongGroup = roles.flatMap((r) => r.object.rules ?? []).some((r) => r.resources?.includes('deployments') && !r.apiGroups?.includes('apps'));
  t.ok(!d.length, 'ci can read and patch Deployments in shop', `It can’t ${d.join(', ')} deployments.${wrongGroup ? ' Deployments are not in that API group: look at the apiVersion of a Deployment.' : ''}`);
  t.ok(!p.length, 'ci can read Pods in shop', `It can’t ${p.join(', ')} pods. Which API group are pods in?`);
  const refused = (label, message, ...asks) => {
    const got = asks.filter((a) => can(...a)).map(([v, , r, n]) => `${v} ${r}${n ? ` in ${n}` : ''}`);
    t.ok(!got.length, label, `${message} It can: ${got.join(', ')}.`);
  };
  refused('It can’t read Secrets', 'The pipeline doesn’t need them.', ['get', '', 'secrets'], ['list', '', 'secrets']);
  refused('It can’t delete anything, or start pods itself', 'Give only the verbs in the task.', ['delete', 'apps', 'deployments'], ['delete', '', 'pods'], ['create', '', 'pods'], ['create', 'apps', 'deployments']);
  refused('It has no rights in another namespace', 'The rights should end at the border of shop.', ['get', 'apps', 'deployments', 'payments'], ['patch', 'apps', 'deployments', 'payments'], ['get', '', 'pods', 'payments']);
  ctx.show('kubectl auth can-i … --as=system:serviceaccount:shop:ci', lines);
  t.ok(roles.some((r) => r.object.metadata.name === 'deployer' && r.object.metadata.namespace === 'shop'), 'The Role is called deployer', 'Name the Role deployer, in the namespace shop.');
}
