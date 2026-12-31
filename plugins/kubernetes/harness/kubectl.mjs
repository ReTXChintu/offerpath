// What kubectl prints about the simulated cluster: get, describe, logs,
// events and rollout status, in kubectl's own layout.
import { formatCpu, formatMemory } from './quantity.mjs';
import { selects } from './manifest.mjs';

export function age(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 120) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 10) return s % 60 ? `${m}m${s % 60}s` : `${m}m`;
  if (m < 180) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 8) return m % 60 ? `${h}h${m % 60}m` : `${h}h`;
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  return rows.map((r) => r.map((c, i) => (i === r.length - 1 ? String(c) : String(c).padEnd(widths[i] + 3))).join('').trimEnd());
}

/** The STATUS column of `kubectl get pods`. */
export function podStatus(pod) {
  let reason = pod.status.phase;
  const inits = pod.status.initContainers ?? [];
  let initializing = false;
  for (const [i, s] of inits.entries()) {
    if (s.state.kind === 'terminated' && s.state.exitCode === 0) continue;
    if (s.sidecar && s.started) continue;
    if (s.state.kind === 'terminated') reason = `Init:${s.state.reason}`;
    else if (s.state.kind === 'waiting' && s.state.reason && !['PodInitializing', 'ContainerCreating'].includes(s.state.reason)) reason = `Init:${s.state.reason}`;
    else reason = `Init:${i}/${inits.length}`;
    initializing = true;
    break;
  }
  if (!initializing) {
    let running = false;
    for (const s of [...pod.status.containers].reverse()) {
      if (s.state.kind === 'waiting' && s.state.reason) reason = s.state.reason;
      else if (s.state.kind === 'terminated') reason = s.state.reason;
      else if (s.ready && s.state.kind === 'running') running = true;
    }
    if (reason === 'Completed' && running) reason = pod.status.ready ? 'Running' : 'NotReady';
  }
  if (pod.deleting && !['Succeeded', 'Failed'].includes(pod.status.phase)) reason = 'Terminating';
  return reason;
}

export function createKubectl(cluster) {
  const since = (t) => age(cluster.now() - t);
  const home = cluster.options.namespace ?? 'default';
  const inNs = (kind, ns = home) => cluster.all(kind).filter((o) => (o.metadata.namespace ?? ns) === ns);

  function getPods(labels = {}, { wide = false, ns = home } = {}) {
    const list = inNs('Pod', ns).filter((p) => selects({ matchLabels: labels }, p.metadata.labels));
    if (!list.length) return [`No resources found in ${ns} namespace.`];
    const rows = [['NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE', ...(wide ? ['IP', 'NODE'] : [])]];
    for (const p of list) {
      const all = [...p.status.containers, ...(p.status.initContainers ?? []).filter((s) => s.sidecar)];
      const restarts = all.reduce((n, s) => n + s.restarts, 0);
      const last = Math.max(0, ...all.map((s) => s.last?.finishedAt ?? 0));
      const total = p.spec.containers.length + (p.spec.initContainers ?? []).filter((c) => c.restartPolicy === 'Always').length;
      rows.push([p.metadata.name, `${all.filter((s) => s.ready && s.state.kind === 'running').length}/${total}`, podStatus(p), restarts && last ? `${restarts} (${since(last)} ago)` : String(restarts), since(p.metadata.creationTimestamp), ...(wide ? [p.status.podIP ?? '<none>', p.status.nodeName ?? '<none>'] : [])]);
    }
    return table(rows);
  }

  const TABLES = {
    Deployment: ['NAME READY UP-TO-DATE AVAILABLE AGE', (d) => [`${d.status?.ready ?? 0}/${d.spec.replicas}`, d.status?.updated ?? 0, d.status?.available ?? 0]],
    ReplicaSet: ['NAME DESIRED CURRENT READY AGE', (r) => [r.spec.replicas, cluster.podsOf(r).filter(cluster.active).length, cluster.podsOf(r).filter(cluster.isReady).length]],
    StatefulSet: ['NAME READY AGE', (s) => [`${cluster.podsOf(s).filter(cluster.isReady).length}/${s.spec.replicas}`]],
    Service: ['NAME TYPE CLUSTER-IP EXTERNAL-IP PORT(S) AGE', (s) => [s.spec.type, s.spec.clusterIP ?? '<none>', s.externalIP ?? s.spec.externalName ?? '<none>', (s.spec.ports ?? []).map((p) => `${p.port}${p.nodePort ? `:${p.nodePort}` : ''}/${p.protocol}`).join(',') || '<none>']],
    Ingress: ['NAME CLASS HOSTS ADDRESS PORTS AGE', (i) => [i.spec.ingressClassName ?? '<none>', [...new Set((i.spec.rules ?? []).map((r) => r.host ?? '*'))].join(',') || '*', '203.0.113.5', i.spec.tls?.length ? '80, 443' : '80']],
    PersistentVolumeClaim: ['NAME STATUS VOLUME CAPACITY ACCESS_MODES STORAGECLASS AGE', (c) => [c.status?.phase ?? 'Pending', c.volume?.name ?? '', c.volume ? c.spec.resources.requests.storage : '', c.volume ? c.spec.accessModes.map((m) => ({ ReadWriteOnce: 'RWO', ReadWriteMany: 'RWX', ReadOnlyMany: 'ROX', ReadWriteOncePod: 'RWOP' })[m]).join(',') : '', c.status?.storageClass ?? c.spec.storageClassName ?? '']],
    Job: ['NAME STATUS COMPLETIONS DURATION AGE', (j) => [j.status?.condition?.type ?? 'Running', `${j.status?.succeeded ?? 0}/${j.spec.completions ?? 1}`, age((j.status?.completionTime ?? cluster.now()) - (j.status?.startTime ?? cluster.now()))]],
    CronJob: ['NAME SCHEDULE TIMEZONE SUSPEND ACTIVE LAST_SCHEDULE AGE', (c) => [c.spec.schedule, c.spec.timeZone ?? '<none>', c.spec.suspend ? 'True' : 'False', cluster.all('Job').filter((j) => cluster.ownedBy(j, c) && !j.status?.condition).length, c.status?.lastScheduleTime ? since(c.status.lastScheduleTime) : '<none>']],
    HorizontalPodAutoscaler: ['NAME REFERENCE TARGETS MINPODS MAXPODS REPLICAS AGE', (h) => [`${h.spec.scaleTargetRef.kind}/${h.spec.scaleTargetRef.name}`, (h.status?.metrics ?? []).map((m) => `${m.name}: ${m.current === null ? '<unknown>' : m.percent ? `${m.current}%` : m.name === 'cpu' ? formatCpu(Math.round(m.current)) : formatMemory(m.current)}/${m.percent ? `${m.target}%` : m.target}`).join(', ') || '<unknown>', h.spec.minReplicas, h.spec.maxReplicas, h.status?.current ?? 0]],
  };
  function get(kind, opts = {}) {
    if (kind === 'Pod') return getPods(opts.labels, opts);
    const [head, cells] = TABLES[kind];
    const list = inNs(kind, opts.ns);
    if (!list.length) return [`No resources found in ${opts.ns ?? home} namespace.`];
    return table([head.split(' ').map((h) => h.replaceAll('_', ' ')), ...list.map((o) => [o.metadata.name, ...cells(o), since(o.metadata.creationTimestamp)])]);
  }

  function eventLines(list) {
    if (!list.length) return ['Events:  <none>'];
    const rows = [['Type', 'Reason', 'Age', 'From', 'Message'], ['----', '------', '----', '----', '-------']];
    for (const e of [...list].sort((a, b) => a.last - b.last)) rows.push([e.type, e.reason, e.count > 1 ? `${since(e.last)} (x${e.count} over ${since(e.first)})` : since(e.first), e.from.split(',')[0], e.message]);
    return ['Events:', ...table(rows).map((l) => `  ${l}`)];
  }
  const eventsOf = (o) => cluster.events.filter((e) => e.uid === o.metadata.uid);

  const stamp = (t) => new Date(t).toUTCString().replace('GMT', '+0000');
  const stateLines = (label, s) => {
    const out = [`    ${`${label}:`.padEnd(16)}${s.kind === 'running' ? 'Running' : s.kind === 'waiting' ? 'Waiting' : 'Terminated'}`];
    if (s.kind === 'running') out.push(`      Started:      ${stamp(s.startedAt)}`);
    else if (s.reason) out.push(`      Reason:       ${s.reason}`);
    if (s.kind === 'terminated') out.push(`      Exit Code:    ${s.exitCode}`, `      Started:      ${stamp(s.startedAt)}`, `      Finished:     ${stamp(s.finishedAt)}`);
    return out;
  };
  const probeText = (p) => {
    const attrs = `delay=${p.initialDelaySeconds}s timeout=${p.timeoutSeconds}s period=${p.periodSeconds}s successThreshold=${p.successThreshold} failureThreshold=${p.failureThreshold}`;
    if (p.httpGet) return `http-get http://:${p.httpGet.port}${p.httpGet.path ?? '/'} ${attrs}`;
    if (p.tcpSocket) return `tcp-socket :${p.tcpSocket.port} ${attrs}`;
    return `exec [${(p.exec?.command ?? []).join(' ')}] ${attrs}`;
  };
  /** `kubectl describe pod`, the parts people read. */
  function describePod(pod) {
    const st = pod.status;
    const out = [
      `Name:             ${pod.metadata.name}`,
      `Namespace:        ${pod.metadata.namespace}`,
      `Node:             ${st.nodeName ?? '<none>'}`,
      `Labels:           ${Object.entries(pod.metadata.labels).map(([k, v]) => `${k}=${v}`).join('\n                  ') || '<none>'}`,
      `Status:           ${pod.deleting ? `Terminating (lasts ${since(pod.deleting.at)})` : st.phase}`,
      `IP:               ${st.podIP ?? ''}`,
      ...(pod.metadata.owner ? [`Controlled By:    ${pod.metadata.owner.kind}/${pod.metadata.owner.name}`] : []),
      'Containers:',
    ];
    for (const c of pod.spec.containers) {
      const s = st.containers.find((x) => x.name === c.name);
      out.push(`  ${c.name}:`, `    Image:          ${c.image}`, `    Port:           ${c.ports?.length ? c.ports.map((p) => `${p.containerPort}/${p.protocol ?? 'TCP'}`).join(', ') : '<none>'}`);
      if (s) {
        out.push(...stateLines('State', s.state), ...(s.last ? stateLines('Last State', s.last) : []), `    Ready:          ${s.ready ? 'True' : 'False'}`, `    Restart Count:  ${s.restarts}`);
      }
      for (const [title, set] of [['Limits', c.resources?.limits], ['Requests', c.resources?.requests]]) if (set && Object.keys(set).length) out.push(`    ${title}:`, ...Object.keys(set).sort().map((k) => `      ${`${k}:`.padEnd(10)}${set[k]}`));
      for (const [title, p] of [['Liveness', c.livenessProbe], ['Readiness', c.readinessProbe], ['Startup', c.startupProbe]]) if (p) out.push(`    ${`${title}:`.padEnd(16)}${probeText(p)}`);
    }
    out.push(`QoS Class:        ${st.qosClass}`, ...eventLines(eventsOf(pod)));
    return out.flatMap((l) => l.split('\n'));
  }

  return {
    get,
    describePod,
    events: (o) => eventLines(o ? eventsOf(o) : cluster.events),
    eventsOf,
    logs(pod, { previous = false, container } = {}) {
      const s = pod.status.containers.find((c) => !container || c.name === container);
      const lines = previous ? s?.previousLogs : s?.logs;
      return lines?.length ? [...lines] : [];
    },
    endpoints(name, ns = home) {
      const s = cluster.get('Service', name, ns);
      const list = s?.endpoints ?? [];
      return list.length ? list.map((p) => p.status.podIP).join(',') : '<none>';
    },
    /** `kubectl rollout status`, once: `{ text, done, failed }`. */
    rolloutStatus(name, ns = home) {
      const d = cluster.get('Deployment', name, ns);
      const { status: s, spec } = d;
      if (s.failed) return { done: false, failed: true, text: `error: deployment "${name}" exceeded its progress deadline` };
      if (s.updated < spec.replicas) return { done: false, text: `Waiting for deployment "${name}" rollout to finish: ${s.updated} out of ${spec.replicas} new replicas have been updated...` };
      if (s.replicas > s.updated) return { done: false, text: `Waiting for deployment "${name}" rollout to finish: ${s.replicas - s.updated} old replicas are pending termination...` };
      if (s.available < s.updated) return { done: false, text: `Waiting for deployment "${name}" rollout to finish: ${s.available} of ${s.updated} updated replicas are available...` };
      return { done: true, text: `deployment "${name}" successfully rolled out` };
    },
    rolloutHistory: (name, ns = home) => cluster.setsOf(cluster.get('Deployment', name, ns)).map((r) => ({ revision: r.revision, image: r.template.spec.containers.map((c) => c.image).join(', ') })),
  };
}
