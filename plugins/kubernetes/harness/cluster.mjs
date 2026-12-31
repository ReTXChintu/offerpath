// A small model of a Kubernetes cluster on a virtual clock. `apply` takes
// objects that passed manifest.mjs; the controllers here then do what the real
// ones do, as far as the lessons need: Deployments and their ReplicaSets
// (rolling updates, revisions, rollback), StatefulSets, Jobs, CronJobs, the
// HorizontalPodAutoscaler, PodDisruptionBudgets with evictions, volume claims,
// Service endpoints, the scheduler (scheduler.mjs) and the kubelet
// (kubelet.mjs: pulls, starts, probes, restarts, OOM kills, shutdown).
//
// Everything is deterministic: no real time, no randomness, no jitter.
// docs/learn.md lists where it is simpler than the real thing.
import { nextRun } from './cron.mjs';
import { createKubelet } from './kubelet.mjs';
import { createNetwork } from './network.mjs';
import { nameOf, podRequests, qosClass, selects } from './manifest.mjs';
import { cpuOf, intOrPercent, memoryOf } from './quantity.mjs';
import { schedule } from './scheduler.mjs';

/** Monday 2 March 2026, 09:00 UTC: where every simulated cluster starts. */
export const START = Date.UTC(2026, 2, 2, 9, 0, 0);
const ALPHABET = 'bcdfghjklmnpqrstvwxz2456789';

const sameJson = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (v) =>
  Array.isArray(v) ? v.map(sorted)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sorted(v[k])]))
      : v;
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}
const word = (n, length) => {
  let s = '';
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  for (let i = 0; i < length; i++) {
    s += ALPHABET[x % ALPHABET.length];
    x = (Math.imul(x, 0x5bd1e995) ^ (x >>> 13)) >>> 0;
  }
  return s;
};

/** A uid that looks like one, and sorts by age. */
const uidOf = (n) => `${n.toString(16).padStart(8, '0')}-5c1f-4e0a-9b7d-${(Math.imul(n, 0x9e3779b1) >>> 0).toString(16).padStart(12, '0')}`;

const NODE = { cpu: '2', memory: '4Gi', labels: {}, taints: [], maxPods: 110 };

export function createCluster(options = {}) {
  const now = () => clock.now;
  const clock = { now: options.start ?? START, seq: 0, queue: [] };
  const store = new Map(); // "Kind" -> Map("ns/name" -> object)
  const events = [];
  const recorders = [];
  let counter = options.seed ?? 1;
  let dirty = false;

  const nodes = (options.nodes ?? [{ name: 'node-1' }, { name: 'node-2' }, { name: 'node-3' }]).map((n) => {
    const x = { ...NODE, ...n };
    return {
      name: x.name,
      cpu: cpuOf(x.cpu),
      memory: memoryOf(x.memory),
      maxPods: x.maxPods,
      taints: x.taints,
      labels: { 'kubernetes.io/hostname': x.name, 'kubernetes.io/os': 'linux', ...x.labels },
      cordoned: false,
      ready: true,
      images: new Set(),
    };
  });

  // ---- The clock ----
  /** Calls `fn` after `ms`; the returned timer can be cancelled. */
  const after = (ms, fn) => {
    const timer = { at: clock.now + Math.max(0, ms), seq: clock.seq++, fn };
    const q = clock.queue;
    let i = q.length;
    while (i > 0 && (q[i - 1].at > timer.at)) i--;
    q.splice(i, 0, timer);
    return { cancel: () => (timer.fn = null) };
  };
  const touch = () => (dirty = true);

  // ---- The store ----
  const bucket = (kind) => {
    if (!store.has(kind)) store.set(kind, new Map());
    return store.get(kind);
  };
  const keyOf = (o) => `${o.metadata.namespace ?? ''}/${o.metadata.name}`;
  const all = (kind) => [...bucket(kind).values()];
  const get = (kind, name, ns = options.namespace ?? 'default') => bucket(kind).get(`${ns}/${name}`) ?? bucket(kind).get(`/${name}`) ?? null;
  const put = (o) => {
    o.metadata.uid ??= uidOf(counter++);
    o.metadata.creationTimestamp ??= now();
    bucket(o.kind).set(keyOf(o), o);
    touch();
    return o;
  };
  const drop = (o) => {
    bucket(o.kind).delete(keyOf(o));
    touch();
  };
  const ownedBy = (o, owner) => o.metadata.owner?.uid === owner.metadata.uid;
  const own = (owner) => ({ kind: owner.kind, name: owner.metadata.name, uid: owner.metadata.uid });

  /** Records an event, or counts it again when the same one is already there. */
  function event(o, type, reason, message, from) {
    const last = events.findLast((e) => e.uid === o.metadata.uid && e.reason === reason && e.message === message);
    if (last) {
      last.count++;
      last.last = now();
      return;
    }
    events.push({ type, reason, message, from, kind: o.kind, name: o.metadata.name, namespace: o.metadata.namespace, uid: o.metadata.uid, count: 1, first: now(), last: now() });
  }

  const api = { history: [], options, now, after, touch, all, get, put, drop, event, events, nodes, own, ownedBy };
  const kubelet = createKubelet(api);
  const network = createNetwork(api, kubelet);
  api.network = network;
  api.kubelet = kubelet;

  // ---- Pods ----
  const pods = () => all('Pod');
  const finished = (p) => p.status.phase === 'Succeeded' || p.status.phase === 'Failed';
  const active = (p) => !p.deleting && !finished(p);
  const isReady = (p) => !p.deleting && kubelet.isReady(p);
  const isAvailable = (p, minReadySeconds = 0) => isReady(p) && now() - p.status.readySince >= minReadySeconds * 1000;

  function createPod({ name, namespace, labels, annotations, spec, owner, hash: revision }) {
    const pod = {
      apiVersion: 'v1',
      kind: 'Pod',
      metadata: { name, namespace, labels: { ...labels }, annotations, owner },
      spec: structuredClone(spec),
      status: { phase: 'Pending', nodeName: null, podIP: null, containers: [], conditions: {}, readySince: null, startTime: null },
      revision,
    };
    pod.status.qosClass = qosClass(pod.spec);
    put(pod);
    return pod;
  }
  const deletePod = (pod, grace) => kubelet.terminate(pod, grace);

  function schedulePending() {
    for (const pod of pods()) {
      if (pod.status.nodeName || pod.deleting || finished(pod)) continue;
      const missing = missingClaim(pod);
      const r = missing
        ? { message: `0/${nodes.length} nodes are available: ${missing}. preemption: 0/${nodes.length} nodes are available: ${nodes.length} Preemption is not helpful for scheduling.` }
        : schedule(pod, nodes.filter((n) => n.ready), pods().filter((p) => p.status.nodeName && !finished(p)));
      if (r.node) {
        pod.status.unschedulable = null;
        pod.status.nodeName = r.node.name;
        event(pod, 'Normal', 'Scheduled', `Successfully assigned ${pod.metadata.namespace}/${pod.metadata.name} to ${r.node.name}`, 'default-scheduler');
        kubelet.admit(pod);
        touch();
      } else if (pod.status.unschedulable !== r.message) {
        pod.status.unschedulable = r.message;
        event(pod, 'Warning', 'FailedScheduling', r.message, 'default-scheduler');
      }
    }
  }

  // ---- Volume claims ----
  const classes = options.storageClasses ?? { standard: { default: true, modes: ['ReadWriteOnce', 'ReadWriteOncePod'] } };
  function bindClaims() {
    for (const c of all('PersistentVolumeClaim')) {
      if (c.status?.phase === 'Bound') continue;
      c.status ??= { phase: 'Pending' };
      const name = c.spec.storageClassName ?? Object.keys(classes).find((k) => classes[k].default);
      const type = classes[name];
      if (!type) {
        event(c, 'Warning', 'ProvisioningFailed', `storageclass.storage.k8s.io "${name}" not found`, 'persistentvolume-controller');
        continue;
      }
      const bad = c.spec.accessModes.find((m) => !type.modes.includes(m));
      if (bad) {
        event(c, 'Warning', 'ProvisioningFailed', `failed to provision volume with StorageClass "${name}": the ${name} disks do not support the access mode ${bad}`, 'ebs.csi.aws.com_controller');
        continue;
      }
      c.status = { phase: 'Bound', storageClass: name };
      c.volume = { name: `pvc-${word(hash(keyOf(c)), 8)}`, node: null, data: {} };
      event(c, 'Normal', 'ProvisioningSucceeded', `Successfully provisioned volume ${c.volume.name}`, 'ebs.csi.aws.com_controller');
      touch();
    }
  }
  function missingClaim(pod) {
    for (const v of pod.spec.volumes ?? []) {
      const name = v.persistentVolumeClaim?.claimName;
      if (!name) continue;
      const c = get('PersistentVolumeClaim', name, pod.metadata.namespace);
      if (!c) return `persistentvolumeclaim "${name}" not found`;
      if (c.status?.phase !== 'Bound') return 'pod has unbound immediate PersistentVolumeClaims';
    }
    return null;
  }

  // ---- ReplicaSets ----
  const podsOf = (owner) => pods().filter((p) => ownedBy(p, owner));
  function syncReplicaSet(rs) {
    // Labels decide: a pod that stopped matching is let go, a matching pod without an owner is taken in.
    for (const p of pods()) {
      if (p.metadata.namespace !== rs.metadata.namespace) continue;
      const match = selects(rs.spec.selector, p.metadata.labels);
      if (ownedBy(p, rs) && !match) p.metadata.owner = undefined;
      else if (!p.metadata.owner && match && active(p)) p.metadata.owner = own(rs);
    }
    const mine = podsOf(rs).filter(active);
    const diff = rs.spec.replicas - mine.length;
    for (let i = 0; i < diff; i++) {
      const pod = createPod({
        name: `${rs.metadata.name}-${word(counter * 7919, 5)}`,
        namespace: rs.metadata.namespace,
        labels: rs.spec.template.metadata.labels,
        annotations: rs.spec.template.metadata.annotations,
        spec: rs.spec.template.spec,
        owner: own(rs),
      });
      event(rs, 'Normal', 'SuccessfulCreate', `Created pod: ${pod.metadata.name}`, 'replicaset-controller');
    }
    if (diff < 0) {
      // Pods that are not ready go first, then the newest.
      const order = mine.sort((a, b) => Number(isReady(a)) - Number(isReady(b)) || b.metadata.creationTimestamp - a.metadata.creationTimestamp || (a.metadata.uid < b.metadata.uid ? 1 : -1));
      for (const p of order.slice(0, -diff)) {
        event(rs, 'Normal', 'SuccessfulDelete', `Deleted pod: ${p.metadata.name}`, 'replicaset-controller');
        deletePod(p);
      }
    }
  }
  const available = (owner, seconds) => podsOf(owner).filter((p) => active(p) && isAvailable(p, seconds)).length;

  // ---- Deployments ----
  const setsOf = (d) => all('ReplicaSet').filter((rs) => ownedBy(rs, d)).sort((a, b) => a.revision - b.revision);
  const templateOf = (d) => d.spec.template;
  const currentSet = (d) => setsOf(d).find((rs) => sameJson(rs.template, templateOf(d)));
  function scaleSet(d, rs, replicas) {
    if (rs.spec.replicas === replicas) return false;
    const up = replicas > rs.spec.replicas;
    event(d, 'Normal', 'ScalingReplicaSet', `Scaled ${up ? 'up' : 'down'} replica set ${rs.metadata.name} from ${rs.spec.replicas} to ${replicas}`, 'deployment-controller');
    rs.spec.replicas = replicas;
    touch();
    return true;
  }
  function syncDeployment(d) {
    const { replicas, minReadySeconds, strategy } = d.spec;
    d.status ??= { progress: { since: now(), key: '' } };
    let sets = setsOf(d);
    let current = currentSet(d);
    if (!current || current.revision !== Math.max(...sets.map((s) => s.revision))) {
      // Kubernetes gives a template that comes back (a rollback) the next revision number.
      const revision = Math.max(0, ...sets.map((s) => s.revision)) + 1;
      if (current) current.revision = revision;
      else {
        const template = structuredClone(templateOf(d));
        const id = word(hash(JSON.stringify(sorted(template)) + d.metadata.name), 9);
        const labels = { ...template.metadata.labels, 'pod-template-hash': id };
        current = put({
          apiVersion: 'apps/v1',
          kind: 'ReplicaSet',
          metadata: { name: `${d.metadata.name}-${id}`, namespace: d.metadata.namespace, labels, owner: own(d) },
          spec: {
            replicas: 0,
            selector: { ...d.spec.selector, matchLabels: { ...d.spec.selector.matchLabels, 'pod-template-hash': id } },
            template: { ...template, metadata: { ...template.metadata, labels } },
          },
          template,
          revision,
        });
      }
      d.status.progress = { since: now(), key: '' };
      sets = setsOf(d);
    }
    const old = sets.filter((s) => s !== current);
    const oldTotal = old.reduce((n, s) => n + s.spec.replicas, 0);
    if (strategy.type === 'Recreate') {
      for (const s of old) scaleSet(d, s, 0);
      // The old pods must be gone, not only told to stop.
      if (!old.some((s) => podsOf(s).length)) scaleSet(d, current, replicas);
    } else {
      let surge = intOrPercent(strategy.rollingUpdate.maxSurge, replicas, 'up');
      let unavailable = intOrPercent(strategy.rollingUpdate.maxUnavailable, replicas, 'down');
      if (!surge && !unavailable) unavailable = 1;
      d.status.limits = { surge, unavailable };
      if (current.spec.replicas > replicas) scaleSet(d, current, replicas);
      else if (current.spec.replicas < replicas) {
        const total = oldTotal + current.spec.replicas;
        const room = replicas + surge - total;
        if (room > 0) scaleSet(d, current, Math.min(replicas, current.spec.replicas + room));
      }
      if (oldTotal > 0) {
        const total = oldTotal + current.spec.replicas;
        const min = replicas - unavailable;
        const newUnavailable = current.spec.replicas - available(current, minReadySeconds);
        const down = total - min - newUnavailable;
        let sickRoom = down;
        // Old pods that are not even running well go first.
        for (const s of old) {
          if (sickRoom <= 0) break;
          const sick = s.spec.replicas - available(s, minReadySeconds);
          const n = Math.min(sickRoom, Math.max(0, sick));
          if (n && scaleSet(d, s, s.spec.replicas - n)) sickRoom -= n;
        }
        const up = [...old, current].reduce((n, s) => n + available(s, minReadySeconds), 0);
        let spare = Math.max(0, up - min);
        for (const s of old) {
          const n = Math.min(spare, s.spec.replicas);
          if (down > 0 && n > 0 && scaleSet(d, s, s.spec.replicas - n)) spare -= n;
        }
      }
    }
    for (const s of old.filter((x) => !x.spec.replicas && !podsOf(x).length).slice(0, -d.spec.revisionHistoryLimit || undefined))
      if (d.spec.revisionHistoryLimit < old.length) drop(s);

    // Status, and "has it stopped making progress?"
    const mine = sets.flatMap((s) => podsOf(s)).filter(active);
    // minReadySeconds: look again when a ready pod becomes available.
    for (const p of mine)
      if (minReadySeconds && isReady(p) && !isAvailable(p, minReadySeconds) && p.availableTimer !== p.status.readySince) {
        p.availableTimer = p.status.readySince;
        after(p.status.readySince + minReadySeconds * 1000 - now(), touch);
      }
    const updated = podsOf(current).filter(active);
    const st = d.status;
    st.replicas = mine.length;
    st.updated = updated.length;
    st.ready = mine.filter(isReady).length;
    st.available = mine.filter((p) => isAvailable(p, minReadySeconds)).length;
    st.updatedAvailable = updated.filter((p) => isAvailable(p, minReadySeconds)).length;
    st.revision = current.revision;
    const terminating = sets.flatMap((s) => podsOf(s)).filter((p) => p.deleting).length;
    const done = st.updatedAvailable === replicas && st.replicas === replicas;
    st.done = done;
    const key = `${st.updated}/${st.updatedAvailable}/${oldTotal}`;
    if (st.progress.key !== key || done) st.progress = { since: now(), key };
    st.failed = !done && now() - st.progress.since >= d.spec.progressDeadlineSeconds * 1000;
    st.terminating = terminating;
    if (!done && st.watch !== st.progress.since) {
      st.watch = st.progress.since;
      after(d.spec.progressDeadlineSeconds * 1000, touch);
    }
  }

  // ---- StatefulSets ----
  function syncStatefulSet(s) {
    s.status ??= {};
    const revision = word(hash(JSON.stringify(sorted(s.spec.template))), 9);
    s.status.revision ??= revision;
    const mine = new Map(podsOf(s).map((p) => [p.ordinal, p]));
    const ordered = s.spec.podManagementPolicy === 'OrderedReady';
    const claims = s.spec.volumeClaimTemplates ?? [];
    for (let i = 0; i < s.spec.replicas; i++) {
      let pod = mine.get(i);
      if (pod && finished(pod) && !pod.deleting) deletePod(pod);
      if (!pod) {
        const name = `${s.metadata.name}-${i}`;
        const volumes = [...(s.spec.template.spec.volumes ?? [])];
        for (const c of claims) {
          const claim = `${c.metadata.name}-${name}`;
          if (!get('PersistentVolumeClaim', claim, s.metadata.namespace)) {
            put({ apiVersion: 'v1', kind: 'PersistentVolumeClaim', metadata: { name: claim, namespace: s.metadata.namespace, labels: s.spec.selector.matchLabels }, spec: structuredClone(c.spec) });
            event(s, 'Normal', 'SuccessfulCreate', `create Claim ${claim} Pod ${name} in StatefulSet ${s.metadata.name} success`, 'statefulset-controller');
          }
          volumes.push({ name: c.metadata.name, persistentVolumeClaim: { claimName: claim } });
        }
        pod = createPod({
          name,
          namespace: s.metadata.namespace,
          labels: { ...s.spec.template.metadata.labels, 'statefulset.kubernetes.io/pod-name': name, 'apps.kubernetes.io/pod-index': String(i) },
          spec: { ...s.spec.template.spec, volumes, hostname: name, subdomain: s.spec.serviceName },
          owner: own(s),
          hash: revision,
        });
        pod.ordinal = i;
        event(s, 'Normal', 'SuccessfulCreate', `create Pod ${name} in StatefulSet ${s.metadata.name} successful`, 'statefulset-controller');
      }
      if (ordered && !isReady(pod)) return;
    }
    const extra = [...mine.values()].filter((p) => p.ordinal >= s.spec.replicas).sort((a, b) => b.ordinal - a.ordinal);
    if (extra.length) {
      if (ordered ? !extra[0].deleting : true) for (const p of ordered ? extra.slice(0, 1) : extra) if (!p.deleting) deletePod(p);
      return;
    }
    if (s.spec.updateStrategy.type === 'OnDelete') return;
    const partition = s.spec.updateStrategy.rollingUpdate?.partition ?? 0;
    // A rolling update goes from the highest number down, one pod at a time.
    for (const p of [...mine.values()].sort((a, b) => b.ordinal - a.ordinal)) {
      if (p.ordinal < partition) break;
      if (p.deleting) return;
      if (p.revision !== revision) return void deletePod(p);
      if (!isReady(p)) return;
    }
    s.status.revision = revision;
  }

  // ---- Jobs ----
  function syncJob(job) {
    const st = (job.status ??= { active: 0, succeeded: 0, failed: 0, startTime: now(), counted: new Set() });
    if (st.condition || job.spec.suspend) return;
    const { spec } = job;
    const mine = podsOf(job);
    for (const p of mine)
      if (finished(p) && !st.counted.has(p.metadata.uid)) {
        st.counted.add(p.metadata.uid);
        if (p.status.phase === 'Succeeded') st.succeeded++;
        else {
          st.failed++;
          st.lastFailure = now();
        }
      }
    // OnFailure restarts the container inside the same pod: those restarts count too.
    const restarts = spec.template.spec.restartPolicy === 'OnFailure' ? mine.reduce((n, p) => n + p.status.containers.reduce((m, c) => m + c.restarts, 0), 0) : 0;
    st.retries = st.failed + restarts;
    const end = (type, reason, message) => {
      st.condition = { type, reason, message };
      st.completionTime = now();
      for (const p of mine) if (active(p)) deletePod(p);
      event(job, type === 'Complete' ? 'Normal' : 'Warning', reason, message, 'job-controller');
      if (spec.ttlSecondsAfterFinished !== undefined) after(spec.ttlSecondsAfterFinished * 1000, () => remove(job));
      touch();
    };
    if (st.retries > spec.backoffLimit) return end('Failed', 'BackoffLimitExceeded', 'Job has reached the specified backoff limit');
    const running = mine.filter(active);
    st.active = running.length;
    if (spec.completions === undefined ? st.succeeded && !running.length : st.succeeded >= spec.completions) return end('Complete', 'Completed', 'Job completed');
    if (spec.activeDeadlineSeconds !== undefined) {
      const left = st.startTime + spec.activeDeadlineSeconds * 1000 - now();
      if (left <= 0) return end('Failed', 'DeadlineExceeded', 'Job was active longer than specified deadline');
      if (!st.deadline) st.deadline = after(left, touch);
    }
    const want = spec.completions === undefined ? (st.succeeded ? 0 : spec.parallelism) : Math.min(spec.parallelism, spec.completions - st.succeeded);
    const wait = st.failed ? Math.min(600, 10 * 2 ** (st.failed - 1)) * 1000 - (now() - st.lastFailure) : 0;
    if (running.length < want && wait > 0) return void (st.waitingUntil !== now() + wait && ((st.waitingUntil = now() + wait), after(wait, touch)));
    for (let i = running.length; i < want; i++) {
      const pod = createPod({
        name: `${job.metadata.name}-${word(counter * 7919, 5)}`,
        namespace: job.metadata.namespace,
        labels: { ...spec.template.metadata?.labels, 'batch.kubernetes.io/job-name': job.metadata.name, 'job-name': job.metadata.name },
        spec: spec.template.spec,
        owner: own(job),
      });
      event(job, 'Normal', 'SuccessfulCreate', `Created pod: ${pod.metadata.name}`, 'job-controller');
      st.active++;
    }
  }

  // ---- CronJobs ----
  function syncCronJob(c) {
    c.status ??= { runs: [] };
    const mine = all('Job').filter((j) => ownedBy(j, c));
    for (const [type, keep] of [['Complete', c.spec.successfulJobsHistoryLimit], ['Failed', c.spec.failedJobsHistoryLimit]]) {
      const over = mine.filter((j) => j.status?.condition?.type === type).sort((a, b) => b.status.completionTime - a.status.completionTime).slice(keep);
      for (const j of over) remove(j);
    }
    const key = `${c.spec.schedule}|${c.spec.timeZone}|${c.spec.suspend}`;
    if (c.status.key === key) return;
    c.status.timer?.cancel();
    c.status.key = key;
    const arm = () => {
      if (c.spec.suspend) return;
      const at = nextRun(c.spec.schedule, now(), c.spec.timeZone ?? 'UTC');
      c.status.next = at;
      if (at) c.status.timer = after(at - now(), () => fire(at));
    };
    const fire = (at) => {
      if (get('CronJob', c.metadata.name, c.metadata.namespace) !== c) return;
      const busy = all('Job').filter((j) => ownedBy(j, c) && !j.status?.condition);
      const late = options.cronDelayMs ?? 0;
      const run = { at, job: null, skipped: null };
      c.status.runs.push(run);
      if (busy.length && c.spec.concurrencyPolicy === 'Forbid') {
        run.skipped = 'the previous job is still running';
        event(c, 'Normal', 'JobAlreadyActive', 'Not starting job because prior execution is running and concurrency policy is Forbid', 'cronjob-controller');
      } else if (c.spec.startingDeadlineSeconds !== undefined && late > c.spec.startingDeadlineSeconds * 1000) {
        run.skipped = 'the starting deadline passed';
        event(c, 'Warning', 'MissSchedule', `Missed scheduled time to start a job: ${new Date(at).toUTCString()}`, 'cronjob-controller');
      } else {
        if (c.spec.concurrencyPolicy === 'Replace') for (const j of busy) remove(j);
        const job = put({
          apiVersion: 'batch/v1',
          kind: 'Job',
          metadata: { name: `${c.metadata.name}-${Math.floor(at / 60_000)}`, namespace: c.metadata.namespace, labels: c.spec.jobTemplate.metadata?.labels, owner: own(c) },
          spec: structuredClone(c.spec.jobTemplate.spec),
        });
        run.job = job;
        c.status.lastScheduleTime = at;
        event(c, 'Normal', 'SuccessfulCreate', `Created job ${job.metadata.name}`, 'cronjob-controller');
      }
      arm();
      touch();
    };
    arm();
  }

  // ---- HorizontalPodAutoscalers ----
  const SCALABLE = { Deployment: 1, StatefulSet: 1, ReplicaSet: 1 };
  function syncHpa(h) {
    if (h.status) return;
    h.status = { current: 0, desired: 0, conditions: {}, history: [], recommendations: [] };
    const tick = () => {
      if (get('HorizontalPodAutoscaler', h.metadata.name, h.metadata.namespace) !== h) return;
      evaluateHpa(h);
      after(15_000, tick);
    };
    after(15_000, tick);
  }
  function evaluateHpa(h) {
    const st = h.status;
    const ref = h.spec.scaleTargetRef;
    const target = SCALABLE[ref.kind] ? get(ref.kind, ref.name, h.metadata.namespace) : null;
    if (!target) {
      st.conditions.AbleToScale = { status: 'False', reason: 'FailedGetScale', message: `the HPA controller was unable to get the target's current scale: ${ref.kind.toLowerCase()}s.apps "${ref.name}" not found` };
      return event(h, 'Warning', 'FailedGetScale', `${ref.kind.toLowerCase()}s.apps "${ref.name}" not found`, 'horizontal-pod-autoscaler');
    }
    const current = target.spec.replicas;
    st.current = current;
    if (current === 0) return void (st.conditions.ScalingActive = { status: 'False', reason: 'ScalingDisabled', message: 'scaling is disabled since the replica count of the target is zero' });
    const mine = pods().filter((p) => p.metadata.namespace === h.metadata.namespace && active(p) && selects(target.spec.selector, p.metadata.labels));
    const measured = mine.filter(isReady);
    let desired = -1; // no metric could be read yet
    let reason = 'All metrics below target';
    st.metrics = [];
    for (const m of h.spec.metrics) {
      if (m.type !== 'Resource' && m.type !== 'ContainerResource') continue;
      const src = m.resource ?? m.containerResource;
      const t = src.target;
      const only = m.type === 'ContainerResource' ? src.container : null;
      const value = (p) => kubelet.usage(p, src.name, only);
      const goal = t.averageUtilization;
      const request = (p) => {
        let sum = 0;
        for (const c of p.spec.containers.filter((x) => !only || x.name === only)) {
          const q = c.resources?.requests?.[src.name];
          if (q === undefined) throw new Error(`failed to get ${src.name} utilization: missing request for ${src.name} in container ${c.name} of Pod ${p.metadata.name}`);
          sum += src.name === 'cpu' ? cpuOf(q) : memoryOf(q);
        }
        return sum;
      };
      try {
        if (!measured.length) throw new Error(`failed to get ${src.name} utilization: did not receive metrics for targeted pods (pods might be unready)`);
        const total = measured.reduce((n, p) => n + value(p), 0);
        const per = goal !== undefined
          ? (total * 100) / measured.reduce((n, p) => n + request(p), 0) / goal
          : total / measured.length / (src.name === 'cpu' ? cpuOf(t.averageValue) : memoryOf(t.averageValue));
        if (goal !== undefined) mine.forEach(request);
        const shown = goal !== undefined ? Math.round(per * goal) : total / measured.length;
        st.metrics.push({ name: src.name, current: shown, target: goal ?? t.averageValue, percent: goal !== undefined });
        let want = current;
        if (Math.abs(per - 1) > 0.1) {
          // Pods that are not ready yet count as idle when scaling up, so a slow start is not counted twice.
          const unready = mine.length - measured.length;
          const ratio = per > 1 && unready ? (per * measured.length) / mine.length : per;
          want = per > 1 && ratio <= 1.1 ? current : Math.ceil(ratio * (per > 1 ? mine.length : measured.length) - 1e-9);
        }
        if (want > desired) {
          desired = want;
          if (want > current) reason = `${src.name} resource ${goal !== undefined ? 'utilization (percentage of request)' : ''} above target`.replace('  ', ' ');
        }
        st.conditions.ScalingActive = { status: 'True', reason: 'ValidMetricFound', message: `the HPA was able to successfully calculate a replica count from ${src.name} resource utilization (percentage of request)` };
      } catch (err) {
        st.metrics.push({ name: src.name, current: null, target: goal ?? t.averageValue, percent: goal !== undefined });
        st.conditions.ScalingActive = { status: 'False', reason: 'FailedGetResourceMetric', message: `the HPA was unable to compute the replica count: ${err.message}` };
        event(h, 'Warning', 'FailedGetResourceMetric', err.message, 'horizontal-pod-autoscaler');
      }
    }
    // Below the minimum the metrics don't matter; without any metric nothing changes.
    if (current < h.spec.minReplicas) desired = Math.max(desired, h.spec.minReplicas);
    if (desired < 0) return;
    const up = h.spec.behavior?.scaleUp ?? {};
    const downRule = h.spec.behavior?.scaleDown ?? {};
    st.recommendations.push({ at: now(), n: desired });
    const window = (s) => st.recommendations.filter((r) => r.at > now() - s * 1000 || r.at === now()).map((r) => r.n);
    // Scaling down waits: the highest recommendation of the last five minutes wins.
    const down = Math.max(...window(downRule.stabilizationWindowSeconds ?? 300));
    const upTo = Math.min(...window(up.stabilizationWindowSeconds ?? 0));
    let next = current < upTo ? upTo : current > down ? down : current;
    const before = (s) => {
      const list = st.history.filter((x) => x.at > now() - s * 1000);
      return list.length ? list[0].from : current;
    };
    const allowed = (rule, defaults, dir) => {
      if (rule.selectPolicy === 'Disabled') return current;
      const list = (rule.policies?.length ? rule.policies : defaults).map((p) => {
        const base = before(p.periodSeconds);
        const step = p.type === 'Percent' ? Math.ceil((base * p.value) / 100) : p.value;
        return dir > 0 ? base + step : Math.max(0, base - step);
      });
      const most = (rule.selectPolicy ?? 'Max') === 'Max';
      return dir > 0 === most ? Math.max(...list) : Math.min(...list);
    };
    if (next > current) next = Math.min(next, allowed(up, [{ type: 'Percent', value: 100, periodSeconds: 15 }, { type: 'Pods', value: 4, periodSeconds: 15 }], 1));
    if (next < current) next = Math.max(next, allowed(downRule, [{ type: 'Percent', value: 100, periodSeconds: 15 }], -1));
    const bounded = Math.min(h.spec.maxReplicas, Math.max(h.spec.minReplicas, next));
    st.conditions.ScalingLimited = bounded < next ? { status: 'True', reason: 'TooManyReplicas', message: 'the desired replica count is more than the maximum replica count' } : { status: 'False', reason: 'DesiredWithinRange', message: 'the desired count is within the acceptable range' };
    if (current < h.spec.minReplicas) reason = 'Current number of replicas below Spec.MinReplicas';
    st.desired = bounded;
    if (bounded !== current) {
      st.history.push({ at: now(), from: current, to: bounded });
      target.spec.replicas = bounded;
      event(h, 'Normal', 'SuccessfulRescale', `New size: ${bounded}; reason: ${reason}`, 'horizontal-pod-autoscaler');
      touch();
    }
  }

  // ---- The loop: controllers run until nothing changes any more ----
  const controllers = [
    () => all('PersistentVolumeClaim').length && bindClaims(),
    () => all('CronJob').forEach(syncCronJob),
    () => all('Job').forEach(syncJob),
    () => all('Deployment').forEach(syncDeployment),
    () => all('StatefulSet').forEach(syncStatefulSet),
    () => all('ReplicaSet').forEach(syncReplicaSet),
    schedulePending,
    () => kubelet.syncAll(),
    () => network.syncEndpoints(),
    () => all('HorizontalPodAutoscaler').forEach(syncHpa),
  ];
  function settle() {
    for (let i = 0; i < 200; i++) {
      dirty = false;
      for (const c of controllers) c();
      if (!dirty) break;
    }
    for (const r of recorders) r.sample();
  }

  /** Moves the clock by `ms`, running everything that falls due. `stop` may end it early. */
  function run(ms, stop) {
    settle();
    if (stop?.()) return true;
    const end = clock.now + ms;
    let steps = 0;
    while (clock.queue.length && clock.queue[0].at <= end) {
      const t = clock.queue.shift();
      if (!t.fn) continue;
      clock.now = t.at;
      t.fn();
      // Everything due at the same moment happens before the controllers look again.
      while (clock.queue.length && clock.queue[0].at === clock.now) clock.queue.shift().fn?.();
      if (dirty) settle();
      if (stop?.()) return true;
      if (++steps > 400_000) throw new Error('The simulated cluster never came to rest.');
    }
    clock.now = end;
    return Boolean(stop?.());
  }

  function remove(o, { grace } = {}) {
    if (!o || get(o.kind, o.metadata.name, o.metadata.namespace) !== o) return;
    if (o.kind === 'Pod') return deletePod(o, grace);
    drop(o);
    if (o.kind === 'CronJob') o.status?.timer?.cancel();
    for (const kind of ['ReplicaSet', 'Job', 'Pod']) for (const child of all(kind)) if (ownedBy(child, o)) remove(child);
  }

  /** `kubectl apply` for one admitted object. Returns the line kubectl prints, or `{ error }`. */
  function apply(object) {
    const o = structuredClone(object);
    const live = get(o.kind, o.metadata.name, o.metadata.namespace);
    const ns = o.metadata.namespace;
    if (ns && ns !== 'default' && ns !== options.namespace && !get('Namespace', ns))
      return { error: `Error from server (NotFound): error when creating "${object.file ?? 'app.yaml'}": namespaces "${ns}" not found` };
    const label = nameOf(o);
    if (!live) {
      o.applied = structuredClone(object);
      if (o.kind === 'Pod') o.status = { phase: 'Pending', nodeName: null, podIP: null, containers: [], conditions: {}, readySince: null, startTime: null, qosClass: qosClass(o.spec) };
      put(o);
      return { text: `${label} created` };
    }
    if (live.applied && sameJson(live.applied, object)) return { text: `${label} unchanged` };
    const immutable = (path) => ({ error: `The ${o.kind} "${o.metadata.name}" is invalid: ${path}: field is immutable`, path });
    if (['Deployment', 'ReplicaSet', 'StatefulSet'].includes(o.kind) && !sameJson(live.spec.selector, o.spec.selector)) return immutable('spec.selector');
    if (o.kind === 'Job' && !sameJson(live.spec.template, o.spec.template)) return immutable('spec.template');
    if (o.kind === 'Pod' && !sameJson({ ...live.spec, containers: live.spec.containers.map((c) => ({ ...c, image: 0 })) }, { ...o.spec, containers: o.spec.containers.map((c) => ({ ...c, image: 0 })) }))
      return { error: `The Pod "${o.metadata.name}" is invalid: spec: Forbidden: pod updates may not change fields other than \`spec.containers[*].image\`, \`spec.initContainers[*].image\`, \`spec.activeDeadlineSeconds\`, \`spec.tolerations\` (only additions to existing tolerations) or \`spec.terminationGracePeriodSeconds\` (allow it to be set to 1 if it was previously negative)`, path: 'spec' };
    if (['RoleBinding', 'ClusterRoleBinding'].includes(o.kind) && !sameJson(live.roleRef, o.roleRef)) return { error: `The ${o.kind} "${o.metadata.name}" is invalid: roleRef: Invalid value: ${JSON.stringify(o.roleRef)}: cannot change roleRef`, path: 'roleRef' };
    // Three-way merge: a replicas field that this file does not manage keeps its live value (the HPA's).
    if (o.replicasOmitted && live.replicasOmitted) o.spec.replicas = live.spec.replicas;
    const kept = { uid: live.metadata.uid, creationTimestamp: live.metadata.creationTimestamp, owner: live.metadata.owner };
    Object.assign(live, o, { metadata: { ...o.metadata, ...kept }, applied: structuredClone(object) });
    if (o.kind === 'HorizontalPodAutoscaler') live.status ??= undefined;
    touch();
    return { text: `${label} configured` };
  }

  // ---- What a person does to a cluster ----
  /** `kubectl rollout undo`: back to the previous revision, or to `revision`. */
  function rolloutUndo(name, { revision, namespace } = {}) {
    const d = get('Deployment', name, namespace);
    const sets = setsOf(d);
    const to = revision ? sets.find((s) => s.revision === revision) : sets.at(-2);
    if (!to) return `error: no rollout history found for deployment "${name}"`;
    d.spec.template = structuredClone(to.template);
    touch();
    return `deployment.apps/${name} rolled back`;
  }

  /** May this pod be evicted now, by every PodDisruptionBudget that covers it? */
  function budget(pod) {
    for (const b of all('PodDisruptionBudget')) {
      if (b.metadata.namespace !== pod.metadata.namespace || !selects(b.spec.selector, pod.metadata.labels)) continue;
      const covered = pods().filter((p) => p.metadata.namespace === pod.metadata.namespace && selects(b.spec.selector, p.metadata.labels));
      const owners = new Map(covered.filter((p) => p.metadata.owner).map((p) => [p.metadata.owner.uid, p.metadata.owner]));
      const expected = [...owners.values()].reduce((n, r) => n + (get(r.kind, r.name, pod.metadata.namespace)?.spec.replicas ?? 0), 0) || covered.length;
      const healthy = covered.filter(isReady).length;
      const need = b.spec.minAvailable !== undefined ? intOrPercent(b.spec.minAvailable, expected, 'up') : expected - intOrPercent(b.spec.maxUnavailable ?? 1, expected, 'up');
      if (healthy - 1 < need && isReady(pod))
        return { name: b.metadata.name, message: `Cannot evict pod as it would violate the pod's disruption budget. The disruption budget ${b.metadata.name} needs ${need} healthy pods and has ${healthy} currently` };
    }
    return null;
  }
  /** `kubectl drain`: cordons a node and evicts its pods, waiting on budgets. `{ done, log, blocked }`. */
  function drain(name, { timeoutMs = 300_000, force = false } = {}) {
    const node = nodes.find((n) => n.name === name);
    node.cordoned = true;
    touch();
    settle();
    const log = [`node/${name} cordoned`];
    const mine = pods().filter((p) => p.status.nodeName === name && active(p));
    const bare = mine.filter((p) => !p.metadata.owner);
    if (bare.length && !force) return { done: false, log: [...log, `error: unable to drain node "${name}" due to error: cannot delete Pods that declare no controller (use --force to override): ${bare.map((p) => `${p.metadata.namespace}/${p.metadata.name}`).join(', ')}`], blocked: bare };
    let waiting = mine;
    const end = now() + timeoutMs;
    while (waiting.length && now() < end) {
      const again = [];
      for (const p of waiting) {
        const no = budget(p);
        if (no) {
          const line = `error when evicting pods/"${p.metadata.name}" -n "${p.metadata.namespace}" (will retry after 5s): ${no.message}`;
          if (!log.includes(line)) log.push(line);
          again.push(p);
        } else {
          log.push(`evicting pod ${p.metadata.namespace}/${p.metadata.name}`);
          deletePod(p);
        }
      }
      waiting = again;
      if (waiting.length) run(5000);
      else run(end - now(), () => !pods().some((p) => mine.includes(p)));
    }
    const left = pods().filter((p) => mine.includes(p) && !p.deleting);
    if (!left.length) log.push(`node/${name} drained`);
    return { done: !left.length, log, blocked: left };
  }

  /** Pulls a node's plug: nobody hears from it again. */
  function killNode(name) {
    const node = nodes.find((n) => n.name === name);
    node.ready = false;
    const lost = pods().filter((p) => p.status.nodeName === name && !finished(p));
    for (const p of lost) kubelet.lose(p);
    touch();
    // After 50 s without a heartbeat the node is NotReady and its pods leave the Services…
    after(50_000, () => {
      node.taints = [...node.taints, { key: 'node.kubernetes.io/unreachable', effect: 'NoExecute' }];
      for (const p of lost) {
        p.status.nodeLost = true;
        event(p, 'Warning', 'NodeNotReady', 'Node is not ready', 'node-controller');
      }
      touch();
    });
    // …and 5 minutes later (the default toleration) they are marked for deletion, and replaced.
    after(350_000, () => {
      for (const p of lost) if (!p.deleting) p.deleting = { at: now(), grace: 30, stuck: true };
      touch();
    });
  }

  /** Watches the ready pods that match some labels while the clock runs. */
  function record(labels, ns = options.namespace ?? 'default') {
    const r = { minReady: Infinity, maxReady: 0, maxPods: 0, timeline: [] };
    r.sample = () => {
      const mine = pods().filter((p) => p.metadata.namespace === ns && Object.entries(labels).every(([k, v]) => p.metadata.labels[k] === v));
      const ready = mine.filter(isReady).length;
      const count = mine.filter(active).length;
      r.minReady = Math.min(r.minReady, ready);
      r.maxReady = Math.max(r.maxReady, ready);
      r.maxPods = Math.max(r.maxPods, count);
      const last = r.timeline.at(-1);
      if (last?.ready !== ready || last?.pods !== count) r.timeline.push({ at: now(), ready, pods: count });
    };
    r.sample();
    recorders.push(r);
    r.stop = () => recorders.splice(recorders.indexOf(r), 1);
    return r;
  }

  /** Can this subject do this? The RBAC authorizer: rules only ever add rights. */
  function can({ user, groups = [], serviceAccount, namespace: ns = options.namespace ?? 'default', verb, resource, subresource, group = '', name }) {
    const [saNs, sa] = serviceAccount ? (serviceAccount.includes('/') ? serviceAccount.split('/') : [ns, serviceAccount]) : [];
    const full = subresource ? `${resource}/${subresource}` : resource;
    const isSubject = (s) =>
      (s.kind === 'ServiceAccount' && s.name === sa && s.namespace === saNs) ||
      (s.kind === 'User' && s.name === user) ||
      (s.kind === 'Group' && (groups.includes(s.name) || (sa && ['system:serviceaccounts', `system:serviceaccounts:${saNs}`].includes(s.name))));
    const allows = (r) =>
      (r.verbs.includes('*') || r.verbs.includes(verb)) &&
      ((r.apiGroups ?? []).includes('*') || (r.apiGroups ?? []).includes(group)) &&
      ((r.resources ?? []).includes('*') || (r.resources ?? []).includes(full) || (subresource && (r.resources ?? []).includes(`*/${subresource}`))) &&
      (!r.resourceNames?.length || (name !== undefined && r.resourceNames.includes(name)));
    const bindings = [...all('RoleBinding').filter((b) => b.metadata.namespace === ns), ...all('ClusterRoleBinding')];
    return bindings.some((b) => {
      if (!(b.subjects ?? []).some(isSubject)) return false;
      const role = b.roleRef.kind === 'ClusterRole' ? bucket('ClusterRole').get(`/${b.roleRef.name}`) : bucket('Role').get(`${b.metadata.namespace}/${b.roleRef.name}`);
      return (role?.rules ?? []).some(allows);
    });
  }

  Object.assign(api, {
    apply: (o) => {
      const r = apply(o);
      if (r.text) settle();
      return r;
    },
    run,
    settle,
    remove: (o, how) => {
      remove(o, how);
      settle();
    },
    record,
    can,
    drain,
    killNode,
    rolloutUndo: (name, how) => {
      const r = rolloutUndo(name, how);
      settle();
      return r;
    },
    setsOf,
    currentSet,
    podsOf,
    isReady,
    isAvailable,
    active,
    finished,
    /** The pods with these labels, oldest first. */
    pods: (labels = {}, ns = options.namespace ?? 'default') => pods().filter((p) => p.metadata.namespace === ns && Object.entries(labels).every(([k, v]) => p.metadata.labels[k] === v)),
    requested: (name) => pods().filter((p) => p.status.nodeName === name && !finished(p)).reduce((s, p) => {
      const r = podRequests(p.spec);
      return { cpu: s.cpu + r.cpu, memory: s.memory + r.memory };
    }, { cpu: 0, memory: 0 }),
  });
  return api;
}
