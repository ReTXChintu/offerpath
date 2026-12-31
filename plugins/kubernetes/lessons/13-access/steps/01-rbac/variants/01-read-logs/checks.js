export default async function check(ctx, t) {
  const c = ctx.cluster({ namespace: 'shop' });
  if (!ctx.apply(c)) return;
  const lines = [];
  const can = (verb, resource, subresource) => {
    const yes = c.can({ user: 'asha', groups: ['support'], namespace: 'shop', verb, resource, subresource });
    lines.push(`${`${verb} ${resource}${subresource ? `/${subresource}` : ''}`.padEnd(20)}${yes ? 'yes' : 'no'}`);
    return yes;
  };
  t.ok(can('get', 'pods') && can('list', 'pods'), 'Support can see the pods', 'get and list on pods are needed.');
  t.ok(can('get', 'pods', 'log'), 'Support can read their logs', 'Reading a pod doesn’t include its logs: they are a resource of their own.');
  t.ok(can('get', 'events') && can('list', 'events'), 'Support can see the events', 'get and list on events are needed.');
  t.ok(![can('get', 'secrets'), can('list', 'secrets')].includes(true), 'Secrets stay closed', 'The role still allows reading Secrets.');
  t.ok(![can('create', 'pods', 'exec'), can('get', 'pods', 'exec')].includes(true), 'So does a shell in a pod', 'The role allows pods/exec. Name the log instead of every sub-resource.');
  t.ok(!can('delete', 'pods'), 'Nothing can be deleted', 'The role allows deleting pods.');
  ctx.show('kubectl auth can-i … --as=asha --as-group=support', lines);
}
