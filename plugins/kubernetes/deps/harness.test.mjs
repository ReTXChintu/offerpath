// Tests for the Kubernetes plugin: reading manifests in the API server's words,
// the simulated cluster on its virtual clock, Kustomize, Helm, and the harness
// through the real Node helper.
//
//   node scripts/playgrounds/build-packs.mjs kubernetes --install
//   node --test plugins/kubernetes/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.) What the
// lessons say Kubernetes does is asserted here, against the model.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { nextRun, parseSchedule } from '../harness/cron.mjs';
import { makeContext, makeTester, splitFiles } from '../harness/index.mjs';
import { qosClass, selects } from '../harness/manifest.mjs';
import { cpuOf, memoryOf, parseQuantity } from '../harness/quantity.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** A context for one buffer, as a check gets it. */
const lab = (code = '', main) => {
  const t = makeTester();
  const logs = [];
  const ctx = makeContext({ code, step: {}, root, workDir: '.', t, logs, main });
  return { ctx, t, logs };
};
/** The first problem of a manifest, as one sentence. */
const refusal = (yaml) => {
  const { ctx, t } = lab(yaml);
  assert.equal(ctx.apply(ctx.cluster()), false, 'the manifest was accepted');
  return t.results[0].message;
};
const cluster = (yaml, options = {}) => {
  const { ctx } = lab();
  const c = ctx.cluster(options);
  c.give = (text) => ctx.given(c, text);
  if (yaml) c.give(yaml);
  return c;
};
const web = { port: 3000, startMs: 2000, sigterm: 'drain', user: 1000 };
const images = { 'acme/api:1': web, 'acme/api:2': web };
const deployment = ({ name = 'api', replicas = 3, image = 'acme/api:1', container = '', pod = '', spec = '', labels = `{ app: ${name} }` } = {}) => `
apiVersion: apps/v1
kind: Deployment
metadata: { name: ${name} }
spec:
  replicas: ${replicas}
  selector: { matchLabels: { app: ${name} } }${spec && `\n  ${spec}`}
  template:
    metadata: { labels: ${labels} }
    spec:${pod && `\n      ${pod}`}
      containers:
        - name: api
          image: ${image}
          ports: [{ name: http, containerPort: 3000 }]${container && `\n          ${container}`}
`;
const service = (extra = 'ports: [{ port: 80, targetPort: http }]', name = 'api') => `
---
apiVersion: v1
kind: Service
metadata: { name: ${name} }
spec:
  selector: { app: ${name} }
  ${extra}
`;
const READY = 'readinessProbe: { httpGet: { path: /, port: http }, periodSeconds: 2 }';
const status = (c, labels = { app: 'api' }) => c.kubectl.get('Pod', { labels }).slice(1).map((l) => l.trim().split(/\s{2,}/)[2]);
const reasons = (c, o) => c.kubectl.eventsOf(o).map((e) => e.reason);

describe('reading manifests', () => {
  it('reads quantities', () => {
    assert.deepEqual(['250m', '0.5', '2', 1.5].map(cpuOf), [250, 500, 2000, 1500]);
    assert.deepEqual(['128Mi', '1Gi', '1M', '1e3'].map(memoryOf), [134217728, 1073741824, 1e6, 1000]);
    assert.equal(parseQuantity('12 MB'), null);
  });
  it('splits the buffer into files and keeps the editor’s lines', () => {
    const files = splitFiles('# ==== file: a.yaml ====\nx: 1\n# ==== file: b.yaml ====\ny: 2\n');
    assert.deepEqual(files, { 'a.yaml': { text: 'x: 1', offset: 1 }, 'b.yaml': { text: 'y: 2\n', offset: 3 } });
    assert.deepEqual(Object.keys(splitFiles('x: 1')), ['app.yaml']);
  });
  it('says what is wrong in kubectl’s words, with the learner’s line', () => {
    assert.match(refusal('kind: Pod'), /error validating data: apiVersion not set/);
    assert.match(refusal(deployment().replace('apps/v1', 'v1')), /no matches for kind "Deployment" in version "v1".*\(line 2\)\. Deployment is in apps\/v1/);
    assert.match(refusal(deployment().replace('kind: Deployment', 'kind: Deploymnet')), /no matches for kind "Deploymnet".*\(line 3\)\. Did you mean "Deployment"/);
    assert.match(refusal('apiVersion: apps/v1\nkind: DaemonSet\nmetadata: { name: x }'), /This lab's cluster has no DaemonSet/);
    assert.match(refusal(deployment().replace('          image:', '          imag:')), /strict decoding error: unknown field "spec\.template\.spec\.containers\[0\]\.imag" \(line 13\)\. Did you mean "image"/);
    assert.match(refusal(deployment({ replicas: '"3"' })), /json: cannot unmarshal string into Go struct field DeploymentSpec\.spec\.replicas of type int32 \(line 6\)/);
    assert.match(refusal(deployment({ container: 'env: [{ name: PORT, value: 3000 }]' })), /cannot unmarshal number into Go struct field EnvVar\.spec\.template\.spec\.containers\.env\.value of type string.*put quotes around it/);
    assert.match(refusal(deployment({ container: 'env: [{ name: DEBUG, value: yes }]' })), /cannot unmarshal bool/);
    assert.match(refusal(deployment({ labels: '{ app: web }' })), /The Deployment "api" is invalid: spec\.template\.metadata\.labels: Invalid value: \{"app":"web"\}: `selector` does not match template `labels` \(line 9\)/);
    assert.match(refusal(deployment().replace('  selector: { matchLabels: { app: api } }\n', '')), /spec\.selector: Required value/);
    assert.match(refusal(deployment({ image: '""' })), /containers\[0\]\.image: Required value/);
    assert.match(refusal('a:\n\t- b'), /error parsing app\.yaml.*tab.*\(line 2\)/);
    assert.match(refusal('kind: Pod\nkind: Pod'), /a key can appear only once.*\(line 2\)/);
    assert.match(refusal('# nothing yet'), /no objects passed to apply/);
  });
  it('knows the API server’s own rules', () => {
    const probe = (p) => refusal(deployment({ container: `livenessProbe: ${p}` }));
    assert.match(probe('{ periodSeconds: 5 }'), /livenessProbe: Required value: must specify a handler type/);
    assert.match(probe('{ httpGet: { path: / } }'), /livenessProbe\.httpGet\.port: Required value/);
    assert.match(probe('{ httpGet: { port: http }, successThreshold: 2 }'), /successThreshold: Invalid value: 2: must be 1/);
    assert.match(refusal(deployment({ container: 'resources: { requests: { memory: 512Mi }, limits: { memory: 256Mi } }' })), /resources\.requests: Invalid value: "512Mi": must be less than or equal to memory limit of 256Mi/);
    assert.match(refusal(deployment({ container: 'resources: { limits: { memory: 256MB } }' })), /quantities must match the regular expression.*"256MB" is not a quantity/);
    assert.match(refusal(deployment({ container: 'resources: { limits: { mem: 256Mi } }' })), /must be a standard resource type.*Did you mean "memory"|must be a standard resource type/);
    assert.match(refusal(deployment({ spec: 'strategy: { rollingUpdate: { maxSurge: 0, maxUnavailable: 0 } }' })), /maxUnavailable: Invalid value: 0: may not be 0 when `maxSurge` is 0/);
    assert.match(refusal(deployment({ spec: 'strategy: { type: Recreate, rollingUpdate: { maxSurge: 1 } }' })), /Forbidden: may not be specified when strategy `type` is 'Recreate'/);
    assert.match(refusal(deployment({ container: 'volumeMounts: [{ name: data, mountPath: /data }]' })), /volumeMounts\[0\]\.name: Not found: "data"/);
    assert.match(refusal(deployment({ name: 'My_API' })), /metadata\.name: Invalid value: "My_API": a lowercase RFC 1123 subdomain/);
    assert.match(refusal(service('ports: [{ port: 80, nodePort: 8080 }]\n  type: NodePort')), /provided port is not in the valid range\. The range of valid ports is 30000-32767/);
    assert.match(refusal(service('ports: [{ port: 80 }, { port: 443 }]')), /spec\.ports\[0\]\.name: Required value/);
    assert.match(refusal('apiVersion: v1\nkind: Secret\nmetadata: { name: s }\ndata: { password: p@ss }'), /illegal base64 data at input byte 1.*stringData/);
    assert.match(refusal('apiVersion: v1\nkind: ConfigMap\nmetadata: { name: s }\ndata: { PORT: 3000 }'), /cannot unmarshal number.*of type string/);
    const job = (s) => `apiVersion: batch/v1\nkind: Job\nmetadata: { name: j }\nspec:\n  template:\n    spec:\n      ${s}containers: [{ name: a, image: b }]`;
    assert.match(refusal(job('')), /spec\.template\.spec\.restartPolicy: Required value: valid values: "OnFailure", "Never"/);
    const hpa = (s) => `apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata: { name: h }\nspec: { scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: api }, ${s} }`;
    assert.match(refusal(hpa('minReplicas: 3, maxReplicas: 2')), /maxReplicas: Invalid value: 2: must be greater than or equal to `minReplicas`/);
    assert.match(refusal(hpa('minReplicas: 0, maxReplicas: 2')), /scaling to zero replicas/);
    assert.match(refusal('apiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata: { name: r }\nrules: [{ resources: [pods], verbs: [get] }]'), /rules\[0\]\.apiGroups: Required value.*empty string/);
    assert.match(refusal('apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata: { name: i }\nspec: { rules: [{ http: { paths: [{ path: /, backend: { service: { name: api, port: { number: 80 } } } }] } }] }'), /pathType: Required value: pathType must be specified/);
  });
  it('works out selectors and QoS classes', () => {
    assert.equal(selects({ matchLabels: { app: 'a' }, matchExpressions: [{ key: 'tier', operator: 'NotIn', values: ['db'] }] }, { app: 'a' }), true);
    assert.equal(selects({ matchLabels: { app: 'a', v: '1' } }, { app: 'a' }), false);
    const qos = (resources) => qosClass({ containers: [{ resources }] });
    assert.equal(qos({}), 'BestEffort');
    assert.equal(qos({ requests: { cpu: '100m' } }), 'Burstable');
    assert.equal(qos({ limits: { cpu: '1', memory: '1Gi' } }), 'Guaranteed');
    assert.equal(qos({ requests: { cpu: '1000m', memory: '1Gi' }, limits: { cpu: '1', memory: '1Gi' } }), 'Guaranteed');
    assert.equal(qos({ requests: { memory: '1Gi' }, limits: { memory: '1Gi' } }), 'Burstable');
  });
});

describe('cron schedules', () => {
  const at = (s, zone, from = '2026-03-02T09:00:00Z') => new Date(nextRun(s, Date.parse(from), zone)).toISOString();
  it('finds the next run, also in a time zone', () => {
    assert.equal(at('0 2 * * *'), '2026-03-03T02:00:00.000Z');
    assert.equal(at('*/15 * * * *'), '2026-03-02T09:15:00.000Z');
    assert.equal(at('30 6 * * MON-FRI', undefined, '2026-03-06T07:00:00Z'), '2026-03-09T06:30:00.000Z');
    assert.equal(at('0 2 * * *', 'Asia/Kolkata'), '2026-03-02T20:30:00.000Z');
    assert.equal(at('0 0 1 1 *'), '2027-01-01T00:00:00.000Z');
    assert.equal(at('0 0 13 * 5'), '2026-03-06T00:00:00.000Z', 'day of month or day of week');
    assert.equal(at('@hourly'), '2026-03-02T10:00:00.000Z');
  });
  it('refuses what the CronJob controller refuses', () => {
    assert.match(parseSchedule('0 2 * *').error, /expected exactly 5 fields, found 4/);
    assert.match(parseSchedule('0 24 * * *').error, /end of range \(24\) above maximum \(23\)/);
    assert.match(parseSchedule('0 2 * * 7').error, /above maximum \(6\)/);
    assert.match(parseSchedule('a * * * *').error, /failed to parse int/);
  });
});

describe('Deployments', () => {
  it('replaces a deleted pod, and lets a bare pod stay gone', () => {
    const c = cluster(`${deployment()}\n---\napiVersion: v1\nkind: Pod\nmetadata: { name: bare, labels: { app: bare } }\nspec: { containers: [{ name: api, image: acme/api:1 }] }`, { images });
    c.run(20_000);
    const [first] = c.pods({ app: 'api' });
    c.remove(first);
    c.remove(c.get('Pod', 'bare'));
    c.run(60_000);
    assert.equal(c.pods({ app: 'api' }).filter(c.isReady).length, 3);
    assert.ok(!c.pods({ app: 'api' }).includes(first));
    assert.equal(c.get('Pod', 'bare'), null);
  });
  const roll = (rollingUpdate, replicas = 4, options = {}) => {
    const spec = `strategy: { rollingUpdate: ${rollingUpdate} }`;
    const c = cluster(deployment({ replicas, spec, container: READY }), { images, ...options });
    c.run(30_000);
    const r = c.record({ app: 'api' });
    c.give(deployment({ replicas, spec, container: READY, image: 'acme/api:2' }));
    c.run(120_000);
    return { c, r, done: c.kubectl.rolloutStatus('api').done };
  };
  it('keeps every pod with maxUnavailable 0, and never adds one with maxSurge 0', () => {
    const a = roll('{ maxSurge: 1, maxUnavailable: 0 }');
    assert.deepEqual([a.done, a.r.minReady, a.r.maxPods], [true, 4, 5]);
    const b = roll('{ maxSurge: 0, maxUnavailable: 1 }');
    assert.deepEqual([b.done, b.r.minReady, b.r.maxPods], [true, 3, 4]);
    const d = roll('{ maxSurge: 25%, maxUnavailable: 25% }', 10);
    assert.deepEqual([d.done, d.r.maxPods, d.r.minReady >= 8], [true, 13, true], 'surge rounds up, unavailable rounds down');
  });
  it('gets stuck when the surge has no room, and waits', () => {
    const tight = { nodes: [{ name: 'n1', maxPods: 4 }] };
    const a = roll('{ maxSurge: 1, maxUnavailable: 0 }', 4, tight);
    assert.deepEqual([a.done, a.r.minReady], [false, 4]);
    assert.ok(status(a.c).includes('Pending'));
    assert.equal(roll('{ maxSurge: 0, maxUnavailable: 1 }', 4, tight).done, true);
  });
  it('Recreate stops every old pod before it starts a new one', () => {
    const spec = 'strategy: { type: Recreate }';
    const c = cluster(deployment({ spec }), { images });
    c.run(20_000);
    const r = c.record({ app: 'api' });
    c.give(deployment({ spec, image: 'acme/api:2' }));
    c.run(60_000);
    assert.deepEqual([r.minReady, r.maxPods, c.kubectl.rolloutStatus('api').done], [0, 3, true]);
  });
  it('a release that never gets ready stops half way, passes its deadline, and can be undone', () => {
    const c = cluster(deployment({ container: READY }), { images });
    c.run(20_000);
    const r = c.record({ app: 'api' });
    c.give(deployment({ container: READY, image: 'acme/api:typo' }));
    c.run(30_000);
    assert.ok(status(c).some((s) => /^(ErrImagePull|ImagePullBackOff)$/.test(s)));
    assert.match(c.kubectl.rolloutStatus('api').text, /1 out of 3 new replicas have been updated/);
    c.run(600_000);
    assert.match(c.kubectl.rolloutStatus('api').text, /exceeded its progress deadline/);
    assert.equal(r.minReady, 3, '25% of 3 rounds down to 0 unavailable');
    c.rolloutUndo('api');
    c.run(60_000);
    assert.equal(c.kubectl.rolloutStatus('api').done, true);
    assert.deepEqual(c.kubectl.rolloutHistory('api').map((h) => [h.revision, h.image]), [[2, 'acme/api:typo'], [3, 'acme/api:1']]);
  });
  it('minReadySeconds slows a rollout down', () => {
    const c = cluster(deployment({ spec: 'minReadySeconds: 20', container: READY }), { images });
    c.run(15_000);
    assert.equal(c.kubectl.rolloutStatus('api').done, false);
    c.run(20_000);
    assert.equal(c.kubectl.rolloutStatus('api').done, true);
  });
  it('refuses a new selector, lets a relabelled pod go, and takes orphans in', () => {
    const c = cluster(deployment(), { images });
    c.run(10_000);
    const set = c.currentSet(c.get('Deployment', 'api'));
    const [pod] = c.pods({ app: 'api' });
    pod.metadata.labels = { app: 'debug' };
    c.touch();
    c.run(10_000);
    assert.deepEqual([pod.metadata.owner, c.podsOf(set).length], [undefined, 3]);
    assert.throws(() => c.give(deployment().replaceAll('app: api', 'app: web')), /spec\.selector: field is immutable/);
  });
});

describe('Services and DNS', () => {
  it('has endpoints only for ready pods whose labels match', () => {
    const c = cluster(deployment({ container: READY }) + service(), { images });
    c.run(1500);
    assert.equal(c.network.endpoints('api').length, 0, 'not ready yet');
    c.run(20_000);
    assert.equal(c.network.endpoints('api').length, 3);
    assert.equal(c.network.get('http://api/', 'default').status, 200);
    c.give(service('ports: [{ port: 80, targetPort: http }]').replace('selector: { app: api }', 'selector: { app: apis }'));
    c.run(5000);
    assert.equal(c.kubectl.endpoints('api'), '<none>');
    assert.match(c.network.get('http://api/', 'default').detail, /no endpoints/);
  });
  it('sends to targetPort, and refuses when nothing listens there', () => {
    const c = cluster(deployment() + service('ports: [{ port: 80 }]'), { images });
    c.run(20_000);
    assert.equal(c.network.endpoints('api').length, 3);
    assert.match(c.network.get('http://api', 'default').detail, /nothing listens on port 80/);
    assert.equal(c.network.get('http://api:3000', 'default').error, 'timeout');
  });
  it('resolves names the way cluster DNS does', () => {
    const c = cluster(`apiVersion: v1\nkind: Namespace\nmetadata: { name: shop }\n---${deployment()}${service()}`, { images });
    c.run(20_000);
    const ask = (host, ns) => { const r = c.network.get(`http://${host}/`, ns); return r.status ?? r.error; };
    assert.deepEqual(['api', 'api.default', 'api.default.svc', 'api.default.svc.cluster.local'].map((h) => ask(h, 'shop')), ['ENOTFOUND', 200, 200, 200]);
    assert.equal(ask('api', 'default'), 200);
    assert.equal(ask('localhost', 'default'), 'connection refused');
  });
  it('opens node ports and load balancers to the outside, never a ClusterIP', () => {
    const c = cluster(`${deployment()}${service('type: NodePort\n  ports: [{ port: 80, targetPort: 3000, nodePort: 30080 }]')}${service('ports: [{ port: 80 }]', 'inner')}`, { images });
    c.run(20_000);
    assert.equal(c.network.fetch('http://node-2:30080/').status, 200);
    assert.equal(c.network.fetch('http://node-2:30081/').error, 'connection refused');
    assert.equal(c.network.fetch(`http://${c.get('Service', 'inner').spec.clusterIP}/`).error, 'timeout');
    c.give(service('type: LoadBalancer\n  ports: [{ port: 80, targetPort: 3000 }]'));
    c.run(2000);
    assert.equal(c.network.fetch(`http://${c.get('Service', 'api').externalIP}/`).status, 200);
  });
});

describe('Ingress', () => {
  const ingress = (paths, extra = '') => `
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: { name: web }
spec:
  ingressClassName: traefik
  ${extra}
  rules:
    - host: shop.example.com
      http:
        paths:
${paths.map(([path, type, svc, port = 80]) => `          - { path: ${path}, pathType: ${type}, backend: { service: { name: ${svc}, port: { number: ${port} } } } }`).join('\n')}
`;
  const two = `${deployment()}${service()}---${deployment({ name: 'web' })}${service(undefined, 'web')}`;
  const get = (c, url) => { const r = c.network.fetch(url); return r.pod ? r.service : r.status; };
  it('picks the longest path of whole elements, and answers 404 and 503', () => {
    const c = cluster(two + ingress([['/', 'Prefix', 'web'], ['/api', 'Prefix', 'api'], ['/status', 'Exact', 'api'], ['/gone', 'Prefix', 'nope'], ['/port', 'Prefix', 'api', 3000]]), { images: { 'acme/api:1': { ...web, routes: { '*': 200 } } } });
    c.run(20_000);
    const at = (p) => get(c, `http://shop.example.com${p}`);
    assert.deepEqual(['/', '/api', '/api/x', '/apis', '/status', '/status/x'].map(at), ['web', 'api', 'api', 'web', 'api', 'web']);
    assert.deepEqual([at('/gone'), at('/port'), get(c, 'http://other.example.com/')], [503, 503, 404]);
  });
  it('is served only by a controller that knows its class, and needs its TLS Secret', () => {
    const c = cluster(two + ingress([['/', 'Prefix', 'web']], 'tls: [{ hosts: [shop.example.com], secretName: shop-tls }]'), { images });
    c.run(20_000);
    assert.equal(c.network.fetch('https://shop.example.com/').tls.cert, 'default');
    c.give('apiVersion: v1\nkind: Secret\nmetadata: { name: shop-tls }\ntype: kubernetes.io/tls\nstringData: { tls.crt: a, tls.key: b }');
    assert.equal(c.network.fetch('https://shop.example.com/').tls.cert, 'shop-tls');
    c.give(ingress([['/', 'Prefix', 'web']]).replace('traefik', 'nginx'));
    assert.equal(c.network.fetch('http://shop.example.com/').status, 404);
  });
});

describe('ConfigMaps and Secrets', () => {
  const app = { 'acme/api:1': { ...web, needsEnv: ['DATABASE_URL'] } };
  const config = (url) => `apiVersion: v1\nkind: ConfigMap\nmetadata: { name: cfg }\ndata: { DATABASE_URL: "${url}" }`;
  it('waits for a missing object, starts once it is there, and keeps old variables until a restart', () => {
    const c = cluster(deployment({ replicas: 1, container: 'envFrom: [{ configMapRef: { name: cfg } }]' }), { images: app });
    c.run(10_000);
    const [pod] = c.pods({ app: 'api' });
    assert.deepEqual([status(c)[0], pod.status.containers[0].state.message], ['CreateContainerConfigError', 'configmap "cfg" not found']);
    c.give(config('postgres://a'));
    c.run(10_000);
    assert.equal(status(c)[0], 'Running');
    c.give(config('postgres://b'));
    c.run(300_000);
    assert.equal(c.pods({ app: 'api' })[0].status.containers[0].env.DATABASE_URL, 'postgres://a');
  });
  it('names a missing key, and crashes an app without its variable', () => {
    const c = cluster(`${config('x')}\n---${deployment({ replicas: 1, container: 'env: [{ name: DATABASE_URL, valueFrom: { configMapKeyRef: { name: cfg, key: DB_URL } } }]' })}`, { images: app });
    c.run(5000);
    assert.match(c.pods({ app: 'api' })[0].status.containers[0].state.message, /couldn't find key DB_URL in ConfigMap default\/cfg/);
    const d = cluster(deployment({ replicas: 1 }), { images: app });
    d.run(60_000);
    assert.equal(status(d)[0], 'CrashLoopBackOff');
    assert.match(d.kubectl.logs(d.pods({ app: 'api' })[0], { previous: true }).join('\n'), /Missing required environment variable DATABASE_URL/);
  });
  it('mounts files that follow the object after a minute', () => {
    const c = cluster(`${config('one')}\n---${deployment({ replicas: 1, pod: 'volumes: [{ name: c, configMap: { name: cfg } }]', container: 'volumeMounts: [{ name: c, mountPath: /etc/app }]' })}`, { images });
    c.run(10_000);
    const read = () => c.kubelet.read(c.pods({ app: 'api' })[0], '/etc/app/DATABASE_URL');
    assert.equal(read(), 'one');
    c.give(config('two'));
    c.run(10_000);
    assert.equal(read(), 'one');
    c.run(60_000);
    assert.equal(read(), 'two');
  });
  it('decodes Secrets, and a new line that was encoded with them stays', () => {
    const { ctx } = lab();
    const c = ctx.cluster({ images });
    ctx.given(c, `apiVersion: v1\nkind: Secret\nmetadata: { name: s }\ndata: { A: ${Buffer.from('x\n').toString('base64')} }\nstringData: { B: "y" }\n---${deployment({ replicas: 1, container: 'envFrom: [{ secretRef: { name: s } }]' })}`);
    c.run(5000);
    const { env } = c.pods({ app: 'api' })[0].status.containers[0];
    assert.deepEqual([env.A, env.B], ['x\n', 'y']);
  });
});

describe('probes', () => {
  const up = { port: 3000, startMs: 25_000, routes: { '/live': 200, '/ready': (a) => (a.up('db') ? 200 : 503), '/all': (a) => (a.up('db') ? 200 : 503) } };
  const with_ = (container, app = up) => cluster(deployment({ replicas: 2, container }) + service(), { images: { 'acme/api:1': app } });
  it('without a readiness probe a pod gets traffic before it listens', () => {
    const c = with_('');
    c.run(5000);
    assert.equal(c.network.endpoints('api').length, 2);
    assert.equal(c.network.get('http://api/', 'default').error, 'connection refused');
  });
  it('a failing readiness probe takes the pod out, and never restarts it', () => {
    const c = with_('readinessProbe: { httpGet: { path: /ready, port: 3000 }, periodSeconds: 5 }');
    c.run(40_000);
    assert.equal(c.network.endpoints('api').length, 2);
    c.kubelet.setDown('db');
    c.run(20_000);
    assert.equal(c.network.endpoints('api').length, 0);
    c.kubelet.setDown('db', false);
    c.run(10_000);
    assert.equal(c.network.endpoints('api').length, 2);
    assert.ok(c.pods({ app: 'api' }).every((p) => p.status.containers[0].restarts === 0));
  });
  it('a liveness probe that asks about the database restarts every pod', () => {
    const c = with_('livenessProbe: { httpGet: { path: /all, port: 3000 }, initialDelaySeconds: 30 }');
    c.run(60_000);
    c.kubelet.setDown('db');
    c.run(300_000);
    assert.ok(c.pods({ app: 'api' }).every((p) => p.status.containers[0].restarts >= 2));
    assert.ok(reasons(c, c.pods({ app: 'api' })[0]).includes('Killing'));
  });
  it('a slow start is killed by liveness alone and saved by a startup probe', () => {
    const live = 'livenessProbe: { httpGet: { path: /live, port: 3000 }, periodSeconds: 5 }';
    const a = with_(live);
    a.run(200_000);
    assert.equal(a.pods({ app: 'api' }).filter((p) => p.status.containers[0].restarts > 1).length, 2);
    const b = with_(`${live}\n          startupProbe: { httpGet: { path: /live, port: 3000 }, periodSeconds: 5, failureThreshold: 12 }`);
    b.run(200_000);
    assert.ok(b.pods({ app: 'api' }).every((p) => p.status.containers[0].restarts === 0 && b.isReady(p)));
  });
  it('says why a probe failed, as the kubelet does', () => {
    const why = (probe, app) => {
      const c = with_(`readinessProbe: ${probe}`, app);
      c.run(40_000);
      return c.kubectl.eventsOf(c.pods({ app: 'api' })[0]).filter((e) => e.reason === 'Unhealthy').at(-1)?.message;
    };
    assert.match(why('{ httpGet: { path: /nope, port: 3000 } }'), /HTTP probe failed with statuscode: 404/);
    assert.match(why('{ httpGet: { path: /live, port: 8080 } }'), /dial tcp 10\.244\.\d+\.\d+:8080: connect: connection refused/);
    assert.match(why('{ httpGet: { path: /slow, port: 3000 } }', { port: 3000, routes: { '/slow': { status: 200, ms: 1500 } } }), /context deadline exceeded/);
    assert.match(why('{ exec: { command: [sh, -c, "exit 0"] } }', { port: 3000, shell: false }), /no such file or directory/);
  });
});

describe('resources', () => {
  const app = (extra) => ({ images: { 'acme/api:1': { ...web, ...extra } } });
  it('kills a container over its memory limit: OOMKilled, exit code 137', () => {
    const c = cluster(deployment({ replicas: 1, container: 'resources: { limits: { memory: 128Mi } }' }), app({ memory: '200Mi' }));
    c.run(60_000);
    const [s] = c.pods({ app: 'api' })[0].status.containers;
    assert.deepEqual([s.last.reason, s.last.exitCode], ['OOMKilled', 137]);
    const d = cluster(deployment({ replicas: 1, container: 'resources: { limits: { memory: 256Mi } }' }), app({ memory: '200Mi', leakPerMinute: '10Mi' }));
    d.run(300_000);
    assert.equal(d.pods({ app: 'api' })[0].status.containers[0].restarts, 0);
    d.run(120_000);
    assert.equal(d.pods({ app: 'api' })[0].status.containers[0].last.reason, 'OOMKilled', 'a leak gets there later');
  });
  it('slows a container down at its CPU limit, and never kills it for that', () => {
    const c = cluster(deployment({ replicas: 1, container: 'resources: { limits: { cpu: 100m } }' }) + service(), app({ requestMs: 50, cpuPerRequestMs: 10 }));
    c.run(20_000);
    assert.equal(Math.round(c.network.get('http://api/', 'default').ms), 50);
    c.network.load({ service: 'api', rps: 40 });
    c.run(20_000);
    assert.ok(c.network.get('http://api/', 'default').ms > 190);
    assert.equal(c.kubelet.usage(c.pods({ app: 'api' })[0], 'cpu'), 100);
    assert.equal(c.pods({ app: 'api' })[0].status.containers[0].restarts, 0);
  });
});

describe('the scheduler', () => {
  const nodes = [
    { name: 'a', labels: { zone: 'z1' } },
    { name: 'b', labels: { zone: 'z2' } },
    { name: 'gpu', labels: { zone: 'z2', gpu: 'true' }, taints: [{ key: 'gpu', value: 'true', effect: 'NoSchedule' }] },
  ];
  const why = (c) => c.pods({ app: 'api' }).find((p) => !p.status.nodeName)?.status.unschedulable;
  it('counts requests, not use, and says why a pod is Pending', () => {
    const c = cluster(deployment({ container: 'resources: { requests: { cpu: 1500m } }' }), { images, nodes });
    c.run(5000);
    assert.deepEqual(status(c).sort(), ['Pending', 'Running', 'Running']);
    assert.equal(why(c), '0/3 nodes are available: 1 node(s) had untolerated taint(s), 2 Insufficient cpu. preemption: 0/3 nodes are available: 1 Preemption is not helpful for scheduling, 2 No preemption victims found for incoming pod.');
    c.get('Deployment', 'api').spec.replicas = 2;
    c.touch();
    c.run(40_000);
    assert.equal(why(c), undefined);
  });
  it('a toleration allows a node, only a selector or affinity asks for it', () => {
    const tolerate = 'tolerations: [{ key: gpu, operator: Equal, value: "true", effect: NoSchedule }]';
    const where = (pod) => {
      const c = cluster(deployment({ pod }), { images, nodes });
      c.run(5000);
      return [...new Set(c.pods({ app: 'api' }).map((p) => p.status.nodeName))].sort().join();
    };
    assert.equal(where(''), 'a,b');
    assert.equal(where(tolerate), 'a,b,gpu');
    assert.equal(where(`${tolerate}\n      nodeSelector: { gpu: "true" }`), 'gpu');
    assert.equal(where('nodeSelector: { gpu: "true" }'), '');
    assert.equal(where(`${tolerate}\n      affinity: { nodeAffinity: { requiredDuringSchedulingIgnoredDuringExecution: { nodeSelectorTerms: [{ matchExpressions: [{ key: gpu, operator: Exists }] }] } } }`), 'gpu');
  });
  it('spreads pods over zones and nodes', () => {
    const spread = (pod, replicas = 2) => {
      const c = cluster(deployment({ replicas, pod }), { images, nodes });
      c.run(5000);
      return c.pods({ app: 'api' }).map((p) => p.status.nodeName);
    };
    assert.deepEqual(spread('topologySpreadConstraints: [{ maxSkew: 1, topologyKey: zone, whenUnsatisfiable: DoNotSchedule, labelSelector: { matchLabels: { app: api } } }]', 4).sort(), ['a', 'a', 'b', 'b']);
    const anti = 'affinity: { podAntiAffinity: { requiredDuringSchedulingIgnoredDuringExecution: [{ topologyKey: kubernetes.io/hostname, labelSelector: { matchLabels: { app: api } } }] } }';
    assert.deepEqual(spread(anti, 3).map(String).sort(), ['a', 'b', 'null'], 'the third has no node left');
  });
  it('drains a node within a PodDisruptionBudget, and replaces the pods of a dead node', () => {
    const pdb = (n) => `\n---\napiVersion: policy/v1\nkind: PodDisruptionBudget\nmetadata: { name: api }\nspec: { minAvailable: ${n}, selector: { matchLabels: { app: api } } }`;
    const c = cluster(deployment({ replicas: 2, container: READY }) + pdb(1), { images });
    c.run(20_000);
    const r = c.record({ app: 'api' });
    const node = c.pods({ app: 'api' })[0].status.nodeName;
    assert.equal(c.drain(node).done, true);
    assert.ok(r.minReady >= 1);
    const d = cluster(deployment({ replicas: 1, container: READY }) + pdb(1), { images });
    d.run(20_000);
    const stuck = d.drain(d.pods({ app: 'api' })[0].status.nodeName, { timeoutMs: 60_000 });
    assert.equal(stuck.done, false);
    assert.match(stuck.log.at(-1), /Cannot evict pod as it would violate the pod's disruption budget.*needs 1 healthy pods and has 1 currently/);
    const e = cluster(deployment(), { images });
    e.run(20_000);
    e.killNode('node-1');
    e.run(60_000);
    assert.equal(e.pods({ app: 'api' }).filter(e.isReady).length, 2);
    e.run(320_000);
    assert.equal(e.pods({ app: 'api' }).filter(e.isReady).length, 3);
  });
});

describe('the HorizontalPodAutoscaler', () => {
  const hpa = (extra = '') => `\n---\napiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata: { name: api }\nspec: { scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: api }, minReplicas: 2, maxReplicas: 10, metrics: [{ type: Resource, resource: { name: cpu, target: { type: Utilization, averageUtilization: 50 } } }]${extra} }`;
  const requests = `resources: { requests: { cpu: 100m } }\n          ${READY}`;
  const start = (container = requests) => {
    const c = cluster(deployment({ replicas: 2, container }) + service() + hpa(), { images: { 'acme/api:1': { ...web, idleCpu: '0m', cpuPerRequestMs: 10 } } });
    c.run(30_000);
    return c;
  };
  const replicas = (c) => c.get('Deployment', 'api').spec.replicas;
  it('scales to ceil(replicas × use / target), at once up and after five minutes down', () => {
    const c = start();
    const load = c.network.load({ service: 'api', rps: 30 }); // 300m over 2 pods: 150% of the request
    c.run(120_000);
    assert.equal(replicas(c), 6, 'ceil(2 × 150 / 50)');
    load.rps = 5;
    c.run(240_000);
    assert.equal(replicas(c), 6, 'still in the stabilization window');
    c.run(120_000);
    assert.equal(replicas(c), 2);
    load.rps = 200;
    c.run(180_000);
    assert.equal(replicas(c), 10, 'never over maxReplicas');
  });
  it('can’t work without a CPU request', () => {
    const c = start(READY);
    c.network.load({ service: 'api', rps: 100 });
    c.run(60_000);
    assert.equal(replicas(c), 2);
    assert.match(c.kubectl.get('HorizontalPodAutoscaler')[1], /<unknown>\/50%/);
    assert.match(c.kubectl.eventsOf(c.get('HorizontalPodAutoscaler', 'api'))[0].message, /missing request for cpu in container api of Pod api-/);
  });
  it('a manifest with replicas takes the number back; one without leaves it alone', () => {
    const c = start();
    c.network.load({ service: 'api', rps: 30 });
    c.run(120_000);
    c.give(deployment({ replicas: 2, container: requests, image: 'acme/api:1' }).replace('metadata: { name: api }', 'metadata: { name: api, annotations: { v: "2" } }'));
    assert.equal(replicas(c), 2);
    c.run(60_000);
    assert.equal(replicas(c), 6);
    const without = (v) => deployment({ container: requests }).replace('  replicas: 3\n', '').replace('metadata: { name: api }', `metadata: { name: api, annotations: { v: "${v}" } }`);
    c.give(without(3)); // the field leaves the file: kubectl apply resets it to 1 this once
    assert.equal(replicas(c), 1);
    c.run(60_000);
    c.give(without(4));
    assert.equal(replicas(c), 6);
  });
});

describe('StatefulSets and volumes', () => {
  const db = (extra = '') => `
apiVersion: v1
kind: Service
metadata: { name: db }
spec: { clusterIP: None, selector: { app: db }, ports: [{ port: 5432 }] }
---
apiVersion: apps/v1
kind: StatefulSet
metadata: { name: db }
spec:
  serviceName: db
  replicas: 3
  selector: { matchLabels: { app: db } }
  template:
    metadata: { labels: { app: db } }
    spec:
      containers:
        - name: postgres
          image: postgres:17
          ${extra}
          volumeMounts: [{ name: data, mountPath: /var/lib/postgresql/data }]
  volumeClaimTemplates:
    - metadata: { name: data }
      spec: { accessModes: [ReadWriteOnce], resources: { requests: { storage: 1Gi } } }
`;
  const pg = { images: { ...images, 'postgres:17': { port: 5432, startMs: 3000, sigterm: 'drain' }, 'postgres:18': { port: 5432, startMs: 3000, sigterm: 'drain' } } };
  it('starts pods in order, with names, addresses and disks that stay', () => {
    const c = cluster(db('readinessProbe: { tcpSocket: { port: 5432 }, periodSeconds: 1 }'), pg);
    c.run(4000);
    assert.deepEqual(c.pods({ app: 'db' }).map((p) => p.metadata.name), ['db-0']);
    c.run(60_000);
    const [zero] = c.pods({ app: 'db' });
    c.kubelet.write(zero, '/var/lib/postgresql/data/row', 'kept');
    c.kubelet.write(zero, '/tmp/x', 'lost');
    c.remove(zero);
    c.run(30_000);
    const again = c.get('Pod', 'db-0');
    assert.notEqual(again, zero);
    assert.deepEqual([c.kubelet.read(again, '/var/lib/postgresql/data/row'), c.kubelet.read(again, '/tmp/x')], ['kept', undefined]);
    assert.equal(c.network.get('postgres://db-1.db:5432', 'default').pod.metadata.name, 'db-1');
    c.get('StatefulSet', 'db').spec.replicas = 1;
    c.touch();
    c.run(60_000);
    assert.deepEqual([c.pods({ app: 'db' }).length, c.all('PersistentVolumeClaim').length], [1, 3], 'the claims stay');
  });
  it('updates from the highest number down', () => {
    const c = cluster(db('readinessProbe: { tcpSocket: { port: 5432 }, periodSeconds: 1 }'), pg);
    c.run(60_000);
    c.give(db('readinessProbe: { tcpSocket: { port: 5432 }, periodSeconds: 1 }').replace('postgres:17', 'postgres:18'));
    const order = [];
    for (let i = 0; i < 60; i++) {
      c.run(1000);
      for (const p of c.pods({ app: 'db' })) if (p.spec.containers[0].image === 'postgres:18' && !order.includes(p.metadata.name)) order.push(p.metadata.name);
    }
    assert.deepEqual(order, ['db-2', 'db-1', 'db-0']);
  });
  it('a ReadWriteOnce disk can’t be used on two nodes, and the default class has no ReadWriteMany', () => {
    const claim = (mode) => `apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata: { name: files }\nspec: { accessModes: [${mode}], resources: { requests: { storage: 1Gi } } }\n---`;
    const pod = 'volumes: [{ name: f, persistentVolumeClaim: { claimName: files } }]';
    const c = cluster(claim('ReadWriteOnce') + deployment({ replicas: 2, pod }), pg);
    c.run(30_000);
    assert.deepEqual(status(c).sort(), ['ContainerCreating', 'Running']);
    assert.ok(c.events.some((e) => e.reason === 'FailedAttachVolume' && /Multi-Attach error/.test(e.message)));
    const d = cluster(claim('ReadWriteMany') + deployment({ replicas: 1, pod }), pg);
    d.run(30_000);
    assert.deepEqual([status(d)[0], d.get('PersistentVolumeClaim', 'files').status.phase], ['Pending', 'Pending']);
  });
});

describe('Jobs and CronJobs', () => {
  const job = (extra, restart = 'Never') => `apiVersion: batch/v1\nkind: Job\nmetadata: { name: migrate }\nspec:\n  ${extra}\n  template: { spec: { restartPolicy: ${restart}, containers: [{ name: m, image: migrate }] } }`;
  const failing = (times) => { let n = 0; return { migrate: { run: { ms: 1000, code: () => (n++ < times ? 1 : 0), log: 'migrating' } } }; };
  it('tries again until it works, or until backoffLimit', () => {
    const c = cluster(job('backoffLimit: 3'), { images: failing(2) });
    c.run(120_000);
    const j = c.get('Job', 'migrate');
    assert.deepEqual([j.status.condition.type, j.status.failed, c.pods({ 'job-name': 'migrate' }).length], ['Complete', 2, 3]);
    const d = cluster(job('backoffLimit: 1'), { images: failing(9) });
    d.run(120_000);
    assert.deepEqual([d.get('Job', 'migrate').status.condition.reason, d.get('Job', 'migrate').status.failed], ['BackoffLimitExceeded', 2]);
    const e = cluster(job('backoffLimit: 3', 'OnFailure'), { images: failing(2) });
    e.run(120_000);
    assert.deepEqual([e.get('Job', 'migrate').status.condition.type, e.pods({ 'job-name': 'migrate' }).length], ['Complete', 1], 'OnFailure restarts in the same pod');
  });
  it('stops at its deadline, runs in parallel, and cleans up after itself', () => {
    const slow = { migrate: { run: { ms: 100_000 } } };
    const c = cluster(job('activeDeadlineSeconds: 30'), { images: slow });
    c.run(60_000);
    assert.equal(c.get('Job', 'migrate').status.condition.reason, 'DeadlineExceeded');
    const d = cluster(job('completions: 4\n  parallelism: 2\n  ttlSecondsAfterFinished: 60'), { images: { migrate: { run: { ms: 10_000 } } } });
    d.run(5000);
    assert.equal(d.pods({ 'job-name': 'migrate' }).length, 2);
    d.run(40_000);
    assert.equal(d.get('Job', 'migrate').status.condition.type, 'Complete');
    d.run(60_000);
    assert.equal(d.get('Job', 'migrate'), null);
  });
  const cron = (extra = '') => `apiVersion: batch/v1\nkind: CronJob\nmetadata: { name: report }\nspec:\n  schedule: "*/5 * * * *"\n  ${extra}\n  jobTemplate: { spec: { template: { spec: { restartPolicy: Never, containers: [{ name: r, image: report }] } } } }`;
  const long = { images: { report: { run: { ms: 7 * 60_000 } } } };
  it('starts on time, and overlaps only when it may', () => {
    const active = (extra) => {
      const c = cluster(cron(extra), long);
      c.run(11 * 60_000);
      return [c.all('Job').filter((j) => !j.status.condition).length, c.get('CronJob', 'report').status.runs.map((r) => Boolean(r.job))];
    };
    assert.deepEqual(active(''), [2, [true, true]]);
    assert.deepEqual(active('concurrencyPolicy: Forbid'), [1, [true, false]]);
    assert.deepEqual(active('concurrencyPolicy: Replace'), [1, [true, true]]);
    const c = cluster(cron('successfulJobsHistoryLimit: 1'), { images: { report: { run: { ms: 1000 } } } });
    c.run(31 * 60_000);
    assert.equal(c.all('Job').length, 1);
  });
});

describe('RBAC', () => {
  it('adds rights only, inside the binding’s namespace', () => {
    const c = cluster(`
apiVersion: v1
kind: Namespace
metadata: { name: shop }
---
apiVersion: v1
kind: ServiceAccount
metadata: { name: ci, namespace: shop }
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata: { name: deploy, namespace: shop }
rules:
  - { apiGroups: [apps], resources: [deployments], verbs: [get, patch] }
  - { apiGroups: [""], resources: [pods/log], verbs: [get] }
  - { apiGroups: [""], resources: [secrets], resourceNames: [tls], verbs: [get] }
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata: { name: ci, namespace: shop }
subjects: [{ kind: ServiceAccount, name: ci, namespace: shop }]
roleRef: { apiGroup: rbac.authorization.k8s.io, kind: Role, name: deploy }
`);
    const can = (verb, resource, more = {}) => c.can({ serviceAccount: 'shop/ci', namespace: 'shop', verb, resource, ...more });
    assert.equal(can('patch', 'deployments', { group: 'apps' }), true);
    assert.equal(can('patch', 'deployments'), false, 'the core group has no deployments');
    assert.equal(can('delete', 'deployments', { group: 'apps' }), false);
    assert.equal(can('patch', 'deployments', { group: 'apps', namespace: 'default' }), false);
    assert.deepEqual([can('get', 'pods', { subresource: 'log' }), can('get', 'pods')], [true, false]);
    assert.deepEqual([can('get', 'secrets', { name: 'tls' }), can('get', 'secrets', { name: 'db' }), can('list', 'secrets')], [true, false, false]);
  });
});

describe('shutdown', () => {
  const rollout = (app, pod = '', container = READY) => {
    const v = { ...web, requestMs: 200, ...app };
    const make = (image) => deployment({ replicas: 3, container, pod, image, spec: 'strategy: { rollingUpdate: { maxSurge: 1, maxUnavailable: 0 } }' });
    const c = cluster(make('acme/api:1') + service(), { images: { 'acme/api:1': v, 'acme/api:2': v } });
    c.run(20_000);
    const traffic = c.network.traffic({ url: 'http://api/', from: 'default', rps: 50 });
    c.give(make('acme/api:2'));
    c.run(180_000);
    traffic.stop();
    c.run(5000);
    return { c, traffic, exits: c.history.map((p) => Object.values(p.gone.exits)[0]), took: Math.max(...c.history.map((p) => p.gone.took)) };
  };
  it('an app that exits on SIGTERM cuts requests; one that drains still gets new ones for a moment', () => {
    const cut = rollout({ sigterm: 'exit' });
    assert.ok(cut.traffic.errors['socket hang up (the process exited)'] > 0);
    const drain = rollout({ sigterm: 'drain' });
    assert.equal(drain.traffic.errors['socket hang up (the process exited)'], undefined);
    assert.ok(drain.traffic.errors['connection refused'] > 0, 'the endpoints are taken out a moment later');
  });
  it('a preStop sleep closes the gap: no request fails', () => {
    for (const hook of ['{ sleep: { seconds: 5 } }', '{ exec: { command: [sleep, "5"] } }', '{ exec: { command: [sh, -c, "sleep 5"] } }']) {
      const r = rollout({ sigterm: 'drain' }, '', `${READY}\n          lifecycle: { preStop: ${hook} }`);
      assert.deepEqual([r.traffic.failed, new Set(r.exits)], [0, new Set([0])], hook);
    }
  });
  it('an app that ignores SIGTERM is killed when the grace period ends', () => {
    const r = rollout({ sigterm: 'ignore' }, 'terminationGracePeriodSeconds: 10');
    assert.deepEqual([new Set(r.exits), r.took], [new Set([137]), 10_000]);
  });
  it('a preStop hook that eats the grace period leaves two seconds', () => {
    const r = rollout({ sigterm: 'drain', routes: { '/': { status: 200, ms: 12_000 }, '/ready': 200 } }, 'terminationGracePeriodSeconds: 5', `${READY.replace('path: /,', 'path: /ready,')}\n          lifecycle: { preStop: { sleep: { seconds: 5 } } }`);
    assert.ok(r.exits.includes(137));
  });
  it('init containers run in order first, and a sidecar starts before the app and stops after it', () => {
    const pod = `initContainers:
        - { name: one, image: one }
        - { name: proxy, image: proxy, restartPolicy: Always }`;
    const c = cluster(deployment({ replicas: 1, pod }), { images: { ...images, one: { run: { ms: 3000 } }, proxy: { port: 8080, startMs: 100, sigterm: 'exit' } } });
    c.run(2500);
    assert.equal(status(c)[0], 'Init:0/2');
    c.run(10_000);
    assert.match(c.kubectl.get('Pod')[1], /2\/2 +Running/);
    const [p] = c.pods({ app: 'api' });
    c.remove(p);
    c.run(60_000);
    const end = (list, name) => list.find((s) => s.name === name).exits.at(-1).finishedAt;
    assert.ok(end(p.status.initContainers, 'proxy') >= end(p.status.containers, 'api'));
  });
  it('checks who the container runs as', () => {
    const run = (user, sc) => {
      const c = cluster(deployment({ replicas: 1, container: `securityContext: ${sc}` }), { images: { 'acme/api:1': { ...web, user } } });
      c.run(10_000);
      return c.pods({ app: 'api' })[0].status.containers[0].state.message;
    };
    assert.match(run('root', '{ runAsNonRoot: true }'), /image will run as root/);
    assert.match(run('node', '{ runAsNonRoot: true }'), /non-numeric user \(node\)/);
    assert.equal(run('node', '{ runAsNonRoot: true, runAsUser: 1000 }'), undefined);
    assert.equal(run(1000, '{ runAsNonRoot: true }'), undefined);
  });
});

describe('Kustomize', () => {
  const base = `# ==== file: base/kustomization.yaml ====
resources: [app.yaml]
configMapGenerator: [{ name: cfg, literals: [LOG=info] }]
# ==== file: base/app.yaml ====${deployment({ container: 'envFrom: [{ configMapRef: { name: cfg } }]' })}${service()}`;
  const overlay = (text, more = '') => {
    const { ctx } = lab(`${base}\n# ==== file: prod/kustomization.yaml ====\n${text}\n${more}`);
    const r = ctx.kustomize('prod');
    return r.error ? ctx.sentence(r.error) : Object.fromEntries(r.objects.map((o) => [o.kind, o]));
  };
  it('changes images, replicas, names and labels, and follows the references', () => {
    const o = overlay('resources: [../base]\nnamespace: prod\nnamePrefix: prod-\nlabels: [{ pairs: { env: prod } }]\nimages: [{ name: acme/api, newTag: "7" }]\nreplicas: [{ name: api, count: 5 }]');
    const c = o.Deployment.spec.template.spec.containers[0];
    assert.deepEqual([o.Deployment.metadata.name, o.Deployment.metadata.namespace, o.Deployment.spec.replicas, c.image], ['prod-api', 'prod', 5, 'acme/api:7']);
    assert.equal(c.envFrom[0].configMapRef.name, o.ConfigMap.metadata.name);
    assert.match(o.ConfigMap.metadata.name, /^prod-cfg-[a-z0-9]{10}$/);
    assert.deepEqual([o.Deployment.metadata.labels.env, o.Deployment.spec.selector.matchLabels.env], ['prod', undefined]);
  });
  it('merges patches by container name, and applies JSON patches', () => {
    const o = overlay(`resources: [../base]
patches:
  - path: limits.yaml
  - target: { kind: Service, name: api }
    patch: |-
      - op: replace
        path: /spec/ports/0/port
        value: 8080`, `# ==== file: prod/limits.yaml ====
apiVersion: apps/v1
kind: Deployment
metadata: { name: api }
spec: { template: { spec: { containers: [{ name: api, resources: { limits: { memory: 1Gi } } }, { name: proxy, image: envoy }] } } }`);
    const { containers } = o.Deployment.spec.template.spec;
    assert.deepEqual(containers.map((c) => c.name).sort(), ['api', 'proxy']);
    const api = containers.find((c) => c.name === 'api');
    assert.deepEqual([api.image, api.resources.limits.memory, o.Service.spec.ports[0].port], ['acme/api:1', '1Gi', 8080]);
  });
  it('gives a changed ConfigMap a new name', () => {
    const name = (v) => overlay(`resources: [../base]\nconfigMapGenerator: [{ name: cfg, behavior: merge, literals: [LOG=${v}] }]`).ConfigMap;
    assert.notEqual(name('debug').metadata.name, name('warn').metadata.name);
    assert.equal(name('debug').data.LOG, 'debug');
  });
  it('says what is wrong, with the line', () => {
    assert.match(overlay('resources: [../base]\npatchs: []'), /unknown field "patchs" \(did you mean "patches"\?\) \(line \d+\)/);
    assert.match(overlay('resources: [../bas]'), /no such file or directory/);
    assert.match(overlay('resources: [../base]\npatches: [{ path: p.yaml }]', '# ==== file: prod/p.yaml ====\napiVersion: apps/v1\nkind: Deployment\nmetadata: { name: nope }'), /no matches for Id/);
  });
});

describe('Helm', () => {
  const chart = (template, values = 'replicas: 2\nimage: { repository: acme/api, tag: "1" }\nenv: { LOG: info, A: "b" }', helpers = '') => `# ==== file: Chart.yaml ====
apiVersion: v2
name: api
version: 0.1.0
appVersion: "9"
# ==== file: values.yaml ====
${values}
# ==== file: templates/_helpers.tpl ====
${helpers}
# ==== file: templates/all.yaml ====
${template}`;
  const render = (template, options, values, helpers) => {
    const { ctx } = lab(chart(template, values, helpers));
    const r = ctx.helm('shop', options);
    return r.error ? ctx.sentence(r.error) : Object.values(r.manifests)[0];
  };
  it('renders values, functions, conditions and loops', () => {
    assert.equal(render('a: {{ .Release.Name }}-{{ .Chart.Name }}'), 'a: shop-api');
    assert.equal(render('a: {{ .Values.image.tag | default .Chart.AppVersion | quote }}'), 'a: "1"');
    assert.equal(render('a: {{ .Values.nope | default .Chart.AppVersion | quote }}'), 'a: "9"');
    assert.equal(render('{{- if and .Values.image (gt .Values.replicas 1) }}\na: many\n{{- else }}\na: one\n{{- end }}').trim(), 'a: many');
    assert.equal(render('env:\n{{- range $k, $v := .Values.env }}\n  - { name: {{ $k }}, value: {{ $v | quote }} }\n{{- end }}'), 'env:\n  - { name: A, value: "b" }\n  - { name: LOG, value: "info" }');
    assert.equal(render('a:\n  {{- toYaml .Values.env | nindent 2 }}'), 'a:\n  LOG: info\n  A: b');
    assert.equal(render('{{- with .Values.image }}\na: {{ .repository }}:{{ .tag }}-{{ $.Release.Name }}\n{{- end }}').trim(), 'a: acme/api:1-shop');
    assert.equal(render('a: {{ include "api.name" . | trunc 6 }}', {}, undefined, '{{- define "api.name" -}}\n{{ .Release.Name }}-{{ .Chart.Name }}\n{{- end -}}'), 'a: shop-a');
    assert.equal(render('{{- $n := .Values.replicas }}\na: {{ printf "%d-%s" $n "x" }}').trim(), 'a: 2-x');
  });
  it('takes values files and --set over the defaults', () => {
    assert.equal(render('a: {{ .Values.image.repository }}:{{ .Values.image.tag }}', { set: { 'image.tag': '2' } }), 'a: acme/api:2');
    assert.equal(render('a: {{ .Values.replicas }}', { files: { 'prod.yaml': 'replicas: 7' }, values: ['prod.yaml'] }), 'a: 7');
  });
  it('names the template, the line and the mistake', () => {
    assert.match(render('a: 1\nb: {{ .Values.imge.tag }}'), /executing "api\/templates\/all\.yaml" at <\.Values\.imge\.tag>: nil pointer evaluating interface \{\}\.tag \(line 14\)/);
    assert.match(render('a: {{ .Values.replicas | qoute }}'), /function "qoute" not defined \(did you mean "quote"\?\)/);
    assert.match(render('{{ if .Values.replicas }}\na: 1'), /\{\{if\}\} has no \{\{end\}\}/);
    assert.match(render('a: {{ required "image.sha is required" .Values.image.sha }}'), /error calling required: image\.sha is required/);
    assert.match(render('a:\n{{ toYaml .Values.env | indent 1 }}\n   b: 1'), /YAML parse error on api\/templates\/all\.yaml/);
  });
});

describe('the harness in the Node helper', () => {
  let helper;
  before(async () => {
    const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
    const platform = `${process.platform}-${process.arch}`;
    const pinned = join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, pin.builds[platform].binary);
    helper = await startHelper({ node: existsSync(pinned) ? pinned : process.execPath, roots: [root] });
  });
  after(() => helper.stop());
  const run = (code, checks) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      timeoutMs: 12_000,
      memoryMb: 256,
      step: { id: 's', key: 'l/s', title: 's', check: { type: 'script' }, starter: '', solution: '', checks, extra: {} },
      code,
    });
  const checks = `export default (ctx, t) => {
    const c = ctx.cluster({ images: { 'acme/api:1': { port: 3000 } } });
    if (!ctx.apply(c)) return;
    c.run(3_600_000);
    t.equal(c.network.endpoints('api').length, 3, 'Three endpoints');
    ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  };`;
  it('applies the learner’s YAML and runs an hour of the cluster in no time', async () => {
    const t0 = performance.now();
    const r = await run(deployment() + service(), checks);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.ok(performance.now() - t0 < 5000);
    assert.ok(r.output[0].lines.some((l) => /api-\w+-\w+ +1\/1 +Running/.test(l)));
  });
  it('turns a broken manifest, a broken script and a stuck promise into red lines', async () => {
    const red = async (code, c = checks) => (await run(code, c)).checks.find((x) => !x.ok).message;
    assert.match(await red('a: [1'), /error parsing app\.yaml/);
    assert.match(await red(deployment({ replicas: '"3"' })), /cannot unmarshal string/);
    const js = `export default async (ctx, t) => { const m = await ctx.load(['go']); if (m) t.ok(m.go(), 'goes'); };`;
    assert.match(await red('export const go = (;', js), /syntax error/);
    assert.match(await red('export const other = 1;', js), /Keep `export` on `go`/);
    assert.match(await red(`export const go = () => { throw new Error('no'); };`, js), /no \(your code, line 1\)/);
  });
});
