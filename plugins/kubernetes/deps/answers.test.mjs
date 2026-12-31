// Other answers to the Kubernetes plugin's steps: valid alternatives must pass,
// and likely mistakes must fail on the check that is about them. (plugins:verify
// proves the solutions and the starters; this is for everything in between.)
//
//   node --test plugins/kubernetes/deps/answers.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { makeContext, makeTester } from '../harness/index.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const workDir = mkdtempSync(join(tmpdir(), 'k8s-answers-'));
after(() => rmSync(workDir, { recursive: true, force: true }));

/** Runs a step's checks on `edit(solution)`. The red lines, as one text. */
async function answer(step, edit) {
  const [lesson, name, variant] = step.split('/');
  const lessonDir = readdirSync(join(root, 'lessons')).find((d) => d.slice(3) === lesson);
  let dir = join(root, 'lessons', lessonDir, 'steps');
  dir = join(dir, readdirSync(dir).find((d) => d.slice(3) === name));
  if (variant) dir = join(dir, 'variants', variant);
  const solution = readFileSync(join(dir, readdirSync(dir).find((f) => f.startsWith('solution.'))), 'utf8');
  const code = typeof edit === 'function' ? edit(solution) : edit;
  if (typeof edit === 'function') assert.notEqual(code, solution, 'the edit changed nothing');
  const t = makeTester();
  const spec = await import(pathToFileURL(join(dir, 'checks.js')).href);
  const ctx = makeContext({ code, step: {}, root, workDir, main: spec.main, t, logs: [] });
  await spec.default(ctx, t);
  assert.ok(t.results.length, 'no checks ran');
  return t.results.filter((r) => !r.ok).map((r) => `${r.label}: ${r.message}`).join('\n');
}
const passes = (step, what, edit) =>
  it(`${step}: ${what}`, async () => assert.equal(await answer(step, edit), ''));
const fails = (step, what, edit, why) =>
  it(`${step}: ${what}`, async () => assert.match(await answer(step, edit), why));
/** Replaces text, or adds after it with `$&`. */
const swap = (...pairs) => (s) => {
  let out = s;
  for (const [a, b] of pairs) {
    assert.ok(typeof a === 'string' ? out.includes(a) : a.test(out), `nothing to replace: ${a}`);
    out = out.replace(a, b);
  }
  return out;
};
const cut = (re) => swap([re, '']);

describe('other right answers', () => {
  passes('cluster/reconcile', 'a loop instead of filter and sort', () => `
export const reconcile = ({ desired, pods }) => {
  const alive = [];
  for (const p of pods) if (p.status === 'Running' || p.status === 'Pending') alive.push(p);
  const remove = [];
  while (alive.length > desired) {
    let newest = alive[0];
    for (const p of alive) if (p.createdAt > newest.createdAt) newest = p;
    alive.splice(alive.indexOf(newest), 1);
    remove.push(newest.name);
  }
  return { remove, create: Math.max(0, desired - alive.length) };
};`);
  passes('pods/first-pod', 'JSON-like YAML and single quotes', () => `{ apiVersion: v1, kind: Pod, metadata: { name: api, labels: { app: api } },
  spec: { containers: [{ name: web, image: 'ghcr.io/acme/api:1.4.0', ports: [{ containerPort: 3000, name: http }], env: [{ name: PORT, value: '3000' }] }] } }`);
  passes('pods/init-container', 'a memory volume with another name', swap([/name: catalogue$/gm, 'name: shared'], ['emptyDir: {}', 'emptyDir: { medium: Memory }']));
  passes('deployments/from-pod', 'matchExpressions, an extra label and a probe', swap([/matchLabels:\n +app: api/, 'matchExpressions: [{ key: app, operator: In, values: [api] }]'], ['        app: api\n    spec', '        app: api\n        tier: web\n    spec'], [/$/, '          readinessProbe: { tcpSocket: { port: 3000 } }\n']));
  passes('deployments/rolling-update', 'percentages that come to 1 and 0', swap(['maxSurge: 1', 'maxSurge: 25%'], ['maxUnavailable: 0', 'maxUnavailable: 0%']));
  passes('services/no-endpoints', 'the port by its name, and two labels', swap(['targetPort: 3000', 'targetPort: http'], ['    app: orders-api\n  ports', '    app: orders-api\n    tier: backend\n  ports']));
  passes('services/dns', 'full names and explicit ports', swap(['http://cart', 'http://cart.shop.svc.cluster.local:80/'], ['http://orders.sales', 'http://orders.sales.svc']));
  passes('ingress/two-paths', 'ports by name, the short path first', (s) => {
    const paths = s.split(/(?= {10}- path: )/);
    return [paths[0], paths[2], paths[1]].join('').replaceAll('number: 80', 'name: http');
  });
  passes('config/configmap', 'a block with quotes everywhere', swap(['LOG_LEVEL: info', 'LOG_LEVEL: "info"'], ['"true"', "'true'"]));
  passes('config/secret', 'base64 done right, and envFrom', swap(['stringData:\n  DB_PASSWORD: mug-4-you', `data:\n  DB_PASSWORD: ${Buffer.from('mug-4-you').toString('base64')}`], [/            - name: DB_PASSWORD\n[\s\S]*?key: DB_PASSWORD\n/, ''], ['          env:', '          envFrom: [{ secretRef: { name: orders-db } }]\n          env:']));
  passes('probes/readiness', 'a named port and other timings', swap(['port: 3000\n            periodSeconds: 5', 'port: http\n            initialDelaySeconds: 4\n            failureThreshold: 2'], ['- containerPort: 3000', '- { name: http, containerPort: 3000 }']));
  passes('probes/liveness', 'a TCP check can’t see a hung loop, but a slower HTTP one can', swap(['periodSeconds: 10', 'periodSeconds: 15\n            timeoutSeconds: 3']));
  passes('probes/slow-start', 'fewer, longer periods', swap(['periodSeconds: 5\n            failureThreshold: 24', 'periodSeconds: 10\n            failureThreshold: 13']));
  passes('resources/oom', 'request equal to the limit', swap([/320Mi|384Mi/g, '400Mi']));
  passes('resources/throttled', 'a high limit instead of none', swap(['limits:\n', 'limits:\n              cpu: "1"\n'], ['cpu: 500m', 'cpu: 450m']));
  passes('scheduling/pending', 'node affinity and 0.4', swap(['cpu: 400m', 'cpu: 0.4'], [/nodeSelector:\n +disk: ssd/, 'affinity: { nodeAffinity: { requiredDuringSchedulingIgnoredDuringExecution: { nodeSelectorTerms: [{ matchExpressions: [{ key: disk, operator: NotIn, values: [hdd] }] }] } } }']));
  passes('scheduling/taints', 'Exists on the key, and affinity', swap([/operator: Equal\n +value: gpu\n/, 'operator: Exists\n'], [/nodeSelector:\n +hardware: gpu/, 'affinity: { nodeAffinity: { requiredDuringSchedulingIgnoredDuringExecution: { nodeSelectorTerms: [{ matchExpressions: [{ key: hardware, operator: In, values: [gpu] }] }] } } }']));
  passes('scheduling/spread', 'anti-affinity on zones, and maxUnavailable', swap([/topologySpreadConstraints:[\s\S]*?(?= {6}containers:)/, 'affinity: { podAntiAffinity: { requiredDuringSchedulingIgnoredDuringExecution: [{ topologyKey: topology.kubernetes.io/zone, labelSelector: { matchLabels: { app: checkout } } }] } }\n'], ['minAvailable: 2', 'maxUnavailable: 1']));
  passes('autoscaling/hpa', 'a behaviour of its own', swap([/$/, '  behavior: { scaleUp: { stabilizationWindowSeconds: 0 } }\n'], ['cpu: 250m', 'cpu: "0.25"']));
  passes('stateful/statefulset', 'a readiness probe and a named class', swap(['          volumeMounts:', '          readinessProbe: { exec: { command: [pg_isready] } }\n          volumeMounts:'], ['        accessModes:', '        storageClassName: standard\n        accessModes:']));
  passes('jobs/migration', 'labels, a TTL and explicit completions', swap(['  backoffLimit: 3', '  completions: 1\n  ttlSecondsAfterFinished: 86400\n  backoffLimit: 3'], ['  template:\n', '  template:\n    metadata: { labels: { app: migrate } }\n']));
  passes('jobs/cronjob', 'lists and steps that mean the same', swap(['30 2 * * *', '30 2 */1 1-12 *'], ['activeDeadlineSeconds: 7200', 'activeDeadlineSeconds: 7200\n      backoffLimit: 0']));
  passes('access/rbac', 'one rule per resource, more rules than needed', swap(['resources: [pods]', 'resources: [pods, pods/log]']));
  passes('shutdown/sigterm', 'promisify and a race', () => `
import { promisify } from 'node:util';
export function gracefulShutdown({ server, db, exit, timeoutMs }) {
  let running;
  const stop = async () => {
    await promisify(server.close.bind(server))();
    await db.end();
    return 0;
  };
  const late = () => new Promise((r) => setTimeout(r, timeoutMs, 1));
  return () => (running ??= Promise.race([stop().catch(() => 1), late()]).then(exit));
}`);
  passes('shutdown/prestop', 'an exec hook and a longer grace period', swap([/sleep:\n +seconds: 5/, 'exec: { command: [sh, -c, "sleep 10"] }'], ['Seconds: 40', 'Seconds: 45']));
  passes('debugging/crash-loop', 'the start command left to the image', cut(/ +command: .*\n/));
  passes('debugging/stuck-release', 'the target port by name', swap(['- containerPort: 3000', '- { name: web, containerPort: 3000 }'], ['targetPort: 3000', 'targetPort: web'], ['cpu: 200m', 'cpu: 0.2']));
  passes('packaging/kustomize', 'an inline JSON patch, and a folder path with a slash', swap(['../../base', '../../base/'], ['  - path: resources.yaml', '  - target: { kind: Deployment, name: api }\n    patch: |-\n      - { op: replace, path: /spec/template/spec/containers/0/resources/limits/memory, value: 512Mi }'], [/# ==== file: overlays\/prod\/resources\.yaml[\s\S]*/, '']));
  passes('packaging/helm', 'if and with instead of default and toYaml', swap(['{{ .Values.image.tag | default .Chart.AppVersion }}', '{{ if .Values.image.tag }}{{ .Values.image.tag }}{{ else }}{{ .Chart.AppVersion }}{{ end }}'], ['            {{- toYaml .Values.resources | nindent 12 }}', '            {{- with .Values.resources }}\n{{ toYaml . | indent 12 }}\n            {{- end }}'], ['{{ $value | quote }}', '"{{ $value }}"']));
  passes('project/sound-deployment', 'the security context on the container, a startup probe', swap([/ {6}securityContext:\n.*\n.*\n/, ''], ['          readinessProbe:', '          securityContext: { runAsNonRoot: true, runAsUser: 1000, allowPrivilegeEscalation: false }\n          startupProbe: { httpGet: { path: /health/live, port: 3000 }, failureThreshold: 12, periodSeconds: 5 }\n          readinessProbe:']));
  passes('project/settings-and-entrance', 'key by key instead of envFrom', swap([/envFrom:[\s\S]*?(?= {10}readinessProbe)/, 'env:\n            - { name: LOG_LEVEL, valueFrom: { configMapKeyRef: { name: shop-api, key: LOG_LEVEL } } }\n            - { name: PAGE_SIZE, valueFrom: { configMapKeyRef: { name: shop-api, key: PAGE_SIZE } } }\n            - { name: DATABASE_URL, valueFrom: { secretKeyRef: { name: shop-api, key: DATABASE_URL } } }\n']));
  passes('project/survive-the-day', 'a longer pause, and a budget by maxUnavailable', swap(['seconds: 5', 'seconds: 10'], ['minAvailable: 2', 'maxUnavailable: 1']));
});

describe('likely mistakes', () => {
  fails('cluster/reconcile', 'removes the oldest', swap(['b.createdAt - a.createdAt', 'a.createdAt - b.createdAt']), /Scaling down removes the newest/);
  fails('cluster/reconcile', 'sorts the caller’s list', swap(['const alive = pods.filter((p) => p.status !== \'Terminating\' && p.status !== \'Failed\')', 'const alive = pods.every((p) => p.status === \'Running\') ? pods : pods.filter((p) => p.status !== \'Terminating\' && p.status !== \'Failed\')'], ['[...alive]', 'alive']), /unchanged/);
  fails('pods/first-pod', 'the variable is missing', cut(/ +env:\n.*\n.*\n/), /Missing required environment variable PORT/);
  fails('pods/init-container', 'mounts the volume in one container only', cut(/ +volumeMounts:\n +- name: catalogue\n +mountPath: \/data\n/), /The app starts and stays up/);
  fails('pods/init-container', 'runs the export beside the app', swap([/  initContainers:\n([\s\S]*?)  containers:\n/, '  containers:\n$1']), /runs as an init container/);
  fails('deployments/from-pod', 'two replicas', swap(['replicas: 3', 'replicas: 2']), /3 pods with the label/);
  fails('deployments/rolling-update', 'one missing instead of one extra', swap(['maxSurge: 1', 'maxSurge: 0'], ['maxUnavailable: 0', 'maxUnavailable: 1']), /only 3 pods were ready/);
  fails('deployments/rolling-update', 'both zero', swap(['maxSurge: 1', 'maxSurge: 0']), /may not be 0 when `maxSurge` is 0/);
  fails('deployments/rolling-update', 'no probe any more', cut(/ +readinessProbe:[\s\S]*$/), /readiness probe is still there/);
  fails('deployments/rolling-update/01-no-room', 'smaller requests instead of another strategy', swap(['maxSurge: 0', 'maxSurge: 1'], ['maxUnavailable: 1', 'maxUnavailable: 0'], ['500m', '100m']), /unchanged/);
  fails('services/no-endpoints', 'only the selector', cut(/ +targetPort: 3000\n/), /connection refused: nothing listens on port 80/);
  fails('services/no-endpoints', 'relabels the pods instead', swap([/orders-api/g, 'orders']), /The Deployment is unchanged/);
  fails('services/dns', 'the container’s port', swap(['http://orders.sales', 'http://orders.sales:3000']), /web reaches orders.*timeout/);
  fails('services/dns', 'an IP address', swap(['http://cart', 'http://10.96.0.10']), /uses a name|reaches cart/);
  fails('ingress/two-paths', 'the container’s port', swap(['number: 80', 'number: 3000']), /has no port 3000/);
  fails('ingress/two-paths', 'no certificate', cut(/  tls:\n[\s\S]*?shop-tls\n/), /own certificate/);
  fails('ingress/two-paths', 'Exact paths', swap([/pathType: Prefix/g, 'pathType: Exact']), /answered 404/);
  fails('config/configmap', 'an unquoted number', swap(['"50"', '50']), /cannot unmarshal number/);
  fails('config/configmap', 'another name in the reference', swap([/name: catalogue-config\n$/, 'name: catalog-config\n']), /configmap "catalog-config" not found/);
  fails('config/secret', 'the URL before the password', (s) => { const url = /            - name: DATABASE_URL\n.*\n/.exec(s)[0]; return s.replace(url, '').replace('          env:\n', `          env:\n${url}`); }, /still contains \$\(DB_PASSWORD\)/);
  fails('config/secret', 'the password in the URL', swap(['$(DB_PASSWORD)', 'mug-4-you']), /No password is written/);
  fails('probes/readiness', 'a probe on the front page', swap(['path: /health/ready', 'path: /']), /no pod takes requests/);
  fails('probes/readiness', 'the wrong port', swap(['path: /health/ready\n              port: 3000', 'path: /health/ready\n              port: 80']), /3 pods are ready/);
  fails('probes/liveness', 'no liveness probe', cut(/ +livenessProbe:[\s\S]*$/), /hangs is restarted/);
  fails('probes/liveness', 'the endpoints swapped', swap(['/health/ready', '/x'], ['/health/live', '/health/ready'], ['/x', '/health/live']), /restarts no pod|get no traffic/);
  fails('probes/slow-start', 'a long initial delay', swap([/ +startupProbe:[\s\S]*?failureThreshold: 24\n/, ''], ['failureThreshold: 3', 'failureThreshold: 3\n            initialDelaySeconds: 120']), /hung process is still restarted soon/);
  fails('probes/slow-start', 'a very patient liveness probe', swap([/ +startupProbe:[\s\S]*?failureThreshold: 24\n/, ''], ['failureThreshold: 3', 'failureThreshold: 15']), /restarted soon/);
  fails('probes/slow-start', 'no liveness probe', cut(/ +livenessProbe:[\s\S]*$/), /never restarted/);
  fails('resources/oom', 'only the limit', swap(['320Mi', '64Mi']), /request covers/);
  fails('resources/oom', 'no limit', cut(/ +limits:\n +memory: 384Mi\n/), /memory limit/);
  fails('resources/throttled', 'no requests at all', cut(/ +cpu: 500m\n/), /CPU request says/);
  fails('scheduling/pending', 'no selector', cut(/ +nodeSelector:\n +disk: ssd\n/), /hard disk|nodes with an SSD/);
  fails('scheduling/taints', 'tolerates everything', swap([/- key: dedicated\n +operator: Equal\n +value: gpu\n +effect: NoSchedule/, '- operator: Exists']), /Another taint/);
  fails('scheduling/taints', 'only the selector', cut(/ +tolerations:[\s\S]*?NoSchedule\n/), /untolerated taint/);
  fails('scheduling/taints/01-spot', 'no toleration', cut(/ +tolerations:[\s\S]*?NoSchedule\n/), /chooses the spot node/);
  fails('scheduling/spread', 'a soft constraint', swap(['DoNotSchedule', 'ScheduleAnyway']), /rule, not a wish/);
  fails('scheduling/spread', 'a budget that blocks every drain', swap(['minAvailable: 2', 'minAvailable: 3']), /The drain hangs/);
  fails('scheduling/spread', 'a budget for other pods', swap([/app: checkout\n$/, 'app: check-out\n']), /second drain/);
  fails('autoscaling/hpa', 'no CPU request', cut(/ +cpu: 250m\n/), /missing request for cpu in container api/);
  fails('autoscaling/hpa', 'another Deployment’s name', swap(['kind: Deployment\n    name: api', 'kind: Deployment\n    name: web']), /deployments\.apps "web" not found/);
  fails('autoscaling/hpa', 'a target of 50%', swap(['averageUtilization: 70', 'averageUtilization: 50']), /At midday 8 replicas/);
  fails('stateful/statefulset', 'the mount somewhere else', swap(['mountPath: /var/lib/postgresql/data', 'mountPath: /data']), /order is still there/);
  fails('stateful/statefulset', 'a normal Service', cut(/  clusterIP: None\n/), /headless/);
  fails('jobs/migration', 'OnFailure', swap(['restartPolicy: Never', 'restartPolicy: OnFailure']), /own pod/);
  fails('jobs/migration', 'no deadline', cut(/ +activeDeadlineSeconds: 300\n/), /stopped after 5 minutes/);
  fails('jobs/cronjob', 'no time zone', cut(/ +timeZone: .*\n/), /02:30 in India/);
  fails('jobs/cronjob', 'the default policy', cut(/ +concurrencyPolicy: .*\n/), /skipped while the last one/);
  fails('jobs/cronjob', 'the deadline for starting instead', swap(['      activeDeadlineSeconds: 7200\n', ''], ['  concurrencyPolicy', '  startingDeadlineSeconds: 7200\n  concurrencyPolicy']), /stopped after 2 hours/);
  fails('access/rbac', 'the wrong group for deployments', swap(['apiGroups: [apps]', 'apiGroups: [""]']), /not in that API group/);
  fails('access/rbac', 'stars', swap(['verbs: [get, list, watch, patch]', 'verbs: ["*"]']), /delete deployments/);
  fails('access/rbac', 'a ClusterRoleBinding', (s) => s.replaceAll('kind: Role\n', 'kind: ClusterRole\n').replace('kind: RoleBinding', 'kind: ClusterRoleBinding').replace(/metadata:\n  name: deployer\n  namespace: shop/, 'metadata:\n  name: deployer').replace(/  name: ci-deployer\n  namespace: shop/, '  name: ci-deployer'), /no rights in another namespace/);
  fails('access/rbac/01-read-logs', 'a star for the sub-resources', swap(['pods/log', 'pods/*'], ['    verbs: [get]\n', '    verbs: [get, create]\n']), /shell in a pod|can read their logs/);
  fails('shutdown/sigterm', 'the database first', swap([/      await new Promise[\s\S]*?\}\);\n      await db\.end\(\);/, '      await db.end();\n      await new Promise((r) => server.close(r));']), /database closes after the last request/);
  fails('shutdown/sigterm', 'no time limit', swap(['setTimeout(() => exit(1), timeoutMs)', '0']), /can’t hold it for ever/);
  fails('shutdown/sigterm', 'forgets the second signal', cut(/ +if \(stopping\) return;\n/), /second signal/);
  fails('shutdown/prestop', 'only the grace period', cut(/ +lifecycle:[\s\S]*$/), /connection refused/);
  fails('shutdown/prestop', 'only the hook', swap(['terminationGracePeriodSeconds: 40', 'terminationGracePeriodSeconds: 10']), /export is cut off/);
  fails('shutdown/prestop', 'a pause of a minute and a half', swap(['seconds: 5', 'seconds: 90'], ['Seconds: 40', 'Seconds: 120']), /within a minute/);
  fails('debugging/crash-loop', 'the value in the Deployment', swap(['SMTP_HOST: smtp', 'SMTP_SERVER: smtp'], ['          envFrom:', '          env: [{ name: SMTP_HOST, value: smtp.example.com }]\n          envFrom:']), /still in the ConfigMap/);
  fails('debugging/stuck-release', 'no probe any more', cut(/ +readinessProbe:[\s\S]*?periodSeconds: 5\n/), /probe is still there/);
  fails('packaging/kustomize', 'changes the base', swap(['replicas: 1', 'replicas: 3']), /base is unchanged/);
  fails('packaging/kustomize', 'a patch for a container with another name', swap([/- name: api\n          resources:\n            limits:\n              memory: 512Mi/, '- name: app\n          resources:\n            limits:\n              memory: 512Mi']), /image: Required value|one container/);
  fails('packaging/kustomize', 'a new generator without merge', cut(/    behavior: merge\n/), /behavior must be merge or replace/);
  fails('packaging/helm', 'no quotes', swap(['{{ $value | quote }}', '{{ $value }}']), /cannot unmarshal number/);
  fails('packaging/helm', 'the wrong indentation', swap(['nindent 12', 'nindent 10']), /helm template shop \.|resources come from/);
  fails('packaging/helm', 'the condition forgotten', swap(['{{- if .Values.ingress.enabled }}\n', ''], [/\{\{- end \}\}\n$/, '']), /no Ingress by default/);
  fails('project/sound-deployment', 'a user by name only', cut(/ +runAsUser: 1000\n/), /non-numeric user \(node\)/);
  fails('project/sound-deployment', 'one endpoint for both probes', swap(['/health/live', '/health/ready']), /none is restarted/);
  fails('project/settings-and-entrance', 'the Service without a target port', cut(/ +targetPort: 3000\n/), /HTTP 502/);
  fails('project/survive-the-day', 'the replicas still there', swap(['  strategy:', '  replicas: 3\n  strategy:']), /leaves the number to the HPA/);
  fails('project/survive-the-day', 'no pause before the signal', cut(/ +lifecycle:[\s\S]*?seconds: 5\n/), /No page fails/);
  fails('project/survive-the-day', 'a grace period shorter than the report', swap(['terminationGracePeriodSeconds: 30', 'terminationGracePeriodSeconds: 10']), /slow report/);
  fails('project/survive-the-day', 'the default strategy with a missing pod', swap(['maxUnavailable: 0', 'maxUnavailable: 1']), /never loses a ready pod/);
});
