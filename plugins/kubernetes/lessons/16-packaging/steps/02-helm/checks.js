const PROD = `replicaCount: 4
image: { tag: "1.10" }
env: { LOG_LEVEL: warn, SHOW_STOCK: true, WORKERS: 8 }
resources:
  requests: { cpu: 200m, memory: 256Mi }
  limits: { memory: 512Mi }
ingress: { enabled: true, host: shop.example.com }
`;

export default async function check(ctx, t) {
  const app = ctx.app();
  /** Renders with some values and applies the result: `{ d, ingress, c }`, or null after a red line. */
  const install = (label, options, show) => {
    const r = ctx.helm('shop', options);
    if (r.error) {
      t.fail(label, ctx.sentence(r.error));
      return null;
    }
    const { objects, errors } = ctx.readManifests(r.text);
    if (show) ctx.show(label, r.text.trimEnd().split('\n'));
    if (errors.length) {
      t.fail(label, ctx.sentence({ ...errors[0], line: null }));
      return null;
    }
    t.pass(label);
    const of = (kind) => objects.find((o) => o.object.kind === kind)?.object;
    const d = of('Deployment');
    if (!d) return t.fail('The chart has a Deployment', 'Nothing of kind Deployment was rendered.') || null;
    return { d, api: d.spec.template.spec.containers[0], ingress: of('Ingress') };
  };
  const env = (x) => Object.fromEntries((x.api.env ?? []).map((e) => [e.name, e.value]));

  const dev = install('helm template shop .', {}, true);
  if (!dev) return;
  t.equal(dev.api.image, 'ghcr.io/acme/api:1.4.0', 'Without a tag, the image uses the chart’s appVersion');
  t.equal(dev.d.spec.replicas, 1, 'The default is 1 replica');
  t.equal(env(dev), { LOG_LEVEL: 'debug', PAGE_SIZE: '50' }, 'All entries of env become variables');
  t.equal(dev.api.resources.requests, { memory: '128Mi' }, 'The resources come from the values');
  t.ok(!dev.ingress, 'There is no Ingress by default', 'The Ingress is rendered although ingress.enabled is false.');

  const prod = install('helm template shop . -f prod.yaml', { files: { 'prod.yaml': PROD }, values: ['prod.yaml'] });
  if (!prod) return;
  t.equal([prod.api.image, prod.d.spec.replicas], ['ghcr.io/acme/api:1.10', 4], 'Production gets its own tag and 4 replicas');
  t.equal(env(prod), { LOG_LEVEL: 'warn', PAGE_SIZE: '50', SHOW_STOCK: 'true', WORKERS: '8' }, 'Numbers and booleans arrive as strings');
  t.equal([prod.api.resources.requests, prod.api.resources.limits], [{ cpu: '200m', memory: '256Mi' }, { memory: '512Mi' }], 'The whole resources block is used');
  t.equal(prod.ingress?.spec.rules?.[0]?.host ?? null, 'shop.example.com', 'With ingress.enabled there is an Ingress for the host', prod.ingress ? `Its host is ${prod.ingress.spec.rules?.[0]?.host}.` : 'No Ingress is rendered when ingress.enabled is true.');

  const c = ctx.cluster({ images: { 'ghcr.io/acme/api:1.4.0': app } });
  if (!ctx.apply(c, { text: ctx.helm('shop').text, quiet: true })) return;
  c.run(20_000);
  t.equal(c.network.get('http://shop-api/', 'default').status, 200, 'Installed, the app answers as shop-api');
}
