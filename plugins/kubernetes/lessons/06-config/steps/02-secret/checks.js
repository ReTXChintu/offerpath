const URL_ = 'postgres://orders:mug-4-you@db:5432/orders';

export default async function check(ctx, t) {
  const boot = (a) => {
    const url = a.env.DATABASE_URL;
    if (url === URL_) return null;
    const odd = /\$\(\w+\)/.exec(url ?? '')?.[0];
    return { code: 1, log: [odd ? `Error: the URL still contains ${odd}: that variable is not set before it` : 'error: password authentication failed for user "orders"', '    at Parser.parseErrorMessage (/app/node_modules/pg-protocol/dist/parser.js:285:98)'] };
  };
  const c = ctx.cluster({ images: { 'ghcr.io/acme/orders:3.0.0': ctx.app({ needsEnv: ['DATABASE_URL'], boot }) } });
  if (!ctx.apply(c)) return;
  const secret = ctx.need('Secret', 'orders-db');
  const d = ctx.need('Deployment', 'orders');
  if (!secret || !d) return;
  const value = Buffer.from(secret.object.data?.DB_PASSWORD ?? '', 'base64').toString();
  t.ok(value === 'mug-4-you', 'DB_PASSWORD in the Secret is exactly the password', !value ? 'The Secret has no key DB_PASSWORD.' : /\s$/.test(value) ? `The Secret holds ${JSON.stringify(value)}: there is a line break at the end${ctx.at(secret.line(['data', 'DB_PASSWORD']))}.` : `The Secret holds ${JSON.stringify(value)}.`);
  const text = JSON.stringify(d.raw);
  t.ok(!/mug-\d-you/.test(text), 'No password is written in the Deployment', 'Everyone who can read the Deployment can read the password. Build the URL from the variable.');
  const spec = d.object.spec.template.spec.containers[0];
  const fromSecret = (spec.env ?? []).some((e) => e.valueFrom?.secretKeyRef?.name === 'orders-db') || (spec.envFrom ?? []).some((e) => e.secretRef?.name === 'orders-db');
  t.ok(fromSecret, 'The container reads it from the Secret', 'Refer to the Secret orders-db in the container’s variables.');
  c.run(60_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const [pod] = c.pods({ app: 'orders' });
  const s = pod.status.containers[0];
  const log = c.kubectl.logs(pod, { previous: s.state.kind !== 'running' });
  ctx.show('kubectl logs deploy/orders', log.length ? log : ['(nothing)']);
  t.ok(c.isReady(pod) && !s.restarts, 'The app logs in to the database', s.state.message ?? log[0] ?? 'The app didn’t start.');
}
