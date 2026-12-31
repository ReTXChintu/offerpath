// The cluster's network: Service endpoints, DNS names, Ingress rules, and
// requests that go through all of it. Endpoints change at once in the API;
// the nodes' rules (kube-proxy, the Ingress controller) follow after a lag
// (one second by default), and that lag is why a stopping pod still gets requests.
import { selects } from './manifest.mjs';

const PORTS = { 'http:': 80, 'https:': 443, 'postgres:': 5432, 'postgresql:': 5432, 'redis:': 6379, 'mongodb:': 27017, 'amqp:': 5672 };

export function createNetwork(api, kubelet) {
  const { options, now, after, touch, all, get } = api;
  const lag = options.endpointsLagMs ?? 1000;
  const home = options.namespace ?? 'default';
  const external = options.external ?? {}; // host -> { port, name }: things outside the cluster
  const loads = [];
  let ips = 10;
  let nodePorts = 31000;
  let lbs = 10;

  const targetPort = (pod, port) => {
    if (typeof port === 'number') return port;
    for (const c of pod.spec.containers) for (const p of c.ports ?? []) if (p.name === port) return p.containerPort;
    return null;
  };

  function syncEndpoints() {
    for (const s of all('Service')) {
      if (s.spec.type === 'ExternalName') continue;
      if (!s.spec.clusterIP) s.spec.clusterIP = `10.96.0.${ips++}`;
      if (s.spec.type === 'NodePort' || s.spec.type === 'LoadBalancer') for (const p of s.spec.ports) p.nodePort ??= nodePorts++;
      if (s.spec.type === 'LoadBalancer') s.externalIP ??= `203.0.113.${lbs++}`;
      const matching = s.spec.selector
        ? all('Pod').filter((p) => p.metadata.namespace === s.metadata.namespace && selects({ matchLabels: s.spec.selector }, p.metadata.labels) && !p.deleting && !api.finished(p) && p.status.podIP)
        : [];
      const ready = matching.filter((p) => s.spec.publishNotReadyAddresses || kubelet.isReady(p));
      s.notReady = matching.filter((p) => !ready.includes(p));
      const key = ready.map((p) => p.metadata.uid).join();
      if (s.endpointsKey === key) continue;
      s.endpointsKey = key;
      s.endpoints = ready;
      after(lag, () => (s.programmed = ready));
      touch();
    }
  }

  /** What a host name means inside the cluster, seen from a namespace. */
  function resolve(host, ns) {
    if (external[host]) return { external: external[host] };
    const parts = host.replace(/\.$/, '').replace(/\.svc(\.cluster\.local)?$/, '').split('.');
    const full = /\.svc(\.cluster\.local)?\.?$/.test(host);
    const find = (name, space) => all('Service').find((s) => s.metadata.name === name && s.metadata.namespace === space);
    if (parts.length === 1 && !full) {
      const s = find(parts[0], ns);
      return s ? { service: s } : null;
    }
    if (parts.length === 2) {
      const s = find(parts[0], parts[1]);
      if (s) return { service: s };
      if (full) return null;
    }
    // A StatefulSet pod behind its headless Service: db-0.db, db-0.db.shop.svc.cluster.local
    if (parts.length === 2 || parts.length === 3) {
      const s = find(parts[1], parts[2] ?? ns);
      const pod = s?.spec.clusterIP === 'None' && (s.endpoints ?? []).find((p) => (p.spec.hostname ?? p.metadata.name) === parts[0] && p.spec.subdomain === s.metadata.name);
      if (pod) return { pod };
    }
    const byIp = all('Service').find((s) => s.spec.clusterIP === host);
    if (byIp) return { service: byIp };
    const pod = all('Pod').find((p) => p.status.podIP === host);
    return pod ? { pod } : null;
  }

  const rotation = new Map();
  /** One of a Service's pods for a port, in turn: `{ pod, port }` or `{ error }`. */
  function pick(s, port) {
    const p = s.spec.ports.find((x) => x.port === port);
    if (!p) return { error: 'timeout', detail: `the Service ${s.metadata.name} has no port ${port} (it has ${s.spec.ports.map((x) => x.port).join(', ')})` };
    const list = s.programmed ?? [];
    if (!list.length) return { error: 'connection refused', detail: `the Service ${s.metadata.name} has no endpoints` };
    const n = rotation.get(s.metadata.uid) ?? 0;
    rotation.set(s.metadata.uid, n + 1);
    const pod = list[n % list.length];
    return { pod, port: targetPort(pod, p.targetPort) };
  }

  /** Asks a pod: `{ status, ms, pod, container }` or `{ error }`. */
  function askPod(pod, port, path) {
    if (pod.lost) return { error: 'timeout', detail: `${pod.metadata.name} is on a node that is gone`, pod };
    const s = pod.status.containers.find((c) => kubelet.listening(c, port));
    if (!s) return { error: 'connection refused', detail: `nothing listens on port ${port} of ${pod.metadata.name}`, pod };
    return { ...kubelet.http(pod, s, path), pod, container: s };
  }

  /** One request from inside the cluster (`from`: a pod, or a namespace name). */
  function inside(url, from) {
    const u = new URL(url);
    const ns = typeof from === 'object' && from ? from.metadata.namespace : (from ?? home);
    const port = Number(u.port) || PORTS[u.protocol] || 80;
    if (['localhost', '127.0.0.1'].includes(u.hostname))
      return typeof from === 'object' && from ? askPod(from, port, u.pathname) : { error: 'connection refused', detail: `${u.hostname} is the caller itself` };
    const t = resolve(u.hostname, ns);
    if (!t) return { error: 'ENOTFOUND', detail: `getaddrinfo ENOTFOUND ${u.hostname}` };
    if (t.external) return kubelet.isUp(t.external.name ?? u.hostname) && (t.external.port ?? port) === port ? { status: 200, ms: 10 } : { error: 'connection refused', detail: `connect ECONNREFUSED ${u.hostname}:${port}` };
    if (t.pod) return askPod(t.pod, port, u.pathname);
    const s = t.service;
    if (s.spec.type === 'ExternalName') return inside(url.replace(u.hostname, s.spec.externalName), from);
    if (s.spec.clusterIP === 'None') {
      const pod = (s.programmed ?? [])[0];
      return pod ? askPod(pod, port, u.pathname) : { error: 'ENOTFOUND', detail: `getaddrinfo ENOTFOUND ${u.hostname}` };
    }
    const r = pick(s, port);
    return r.error ? r : askPod(r.pod, r.port, u.pathname);
  }

  const pathMatches = (p, path) => {
    if (p.pathType === 'Exact') return path === p.path;
    const want = p.path.replace(/\/+$/, '');
    return want === '' || path === want || path.startsWith(`${want}/`); // whole path elements: /api matches /api/x, not /apis
  };
  /** The Ingress rule for a request from outside, as an Ingress controller picks it. */
  function route(host, path) {
    const classes = options.ingressClasses ?? { traefik: {} };
    const served = all('Ingress').filter((i) => {
      const name = i.spec.ingressClassName ?? Object.keys(classes).find((k) => classes[k].default);
      return name && classes[name];
    });
    const hits = [];
    for (const i of served)
      for (const r of i.spec.rules ?? []) {
        const wild = r.host?.startsWith('*.');
        if (r.host && r.host !== host && !(wild && host.split('.').slice(1).join('.') === r.host.slice(2))) continue;
        for (const p of r.http?.paths ?? []) if (pathMatches(p, path)) hits.push({ ingress: i, backend: p.backend, score: [r.host ? (wild ? 1 : 2) : 0, p.path?.length ?? 0, p.pathType === 'Exact' ? 1 : 0] });
      }
    hits.sort((a, b) => b.score[0] - a.score[0] || b.score[1] - a.score[1] || b.score[2] - a.score[2]);
    if (hits.length) return hits[0];
    const fallback = served.find((i) => i.spec.defaultBackend);
    return fallback ? { ingress: fallback, backend: fallback.spec.defaultBackend } : null;
  }

  /** One request from outside: a node port, a load balancer's address, or a host an Ingress serves. */
  function outside(url) {
    const u = new URL(url);
    const port = Number(u.port) || PORTS[u.protocol];
    const lb = all('Service').find((s) => s.externalIP === u.hostname);
    if (lb) {
      const r = pick(lb, port);
      return r.error ? r : askPod(r.pod, r.port, u.pathname);
    }
    if (api.nodes.some((n) => n.name === u.hostname)) {
      for (const s of all('Service')) for (const p of s.spec.ports ?? []) if (p.nodePort === port) {
        const r = pick(s, p.port);
        return r.error ? r : askPod(r.pod, r.port, u.pathname);
      }
      return { error: 'connection refused', detail: `no Service has node port ${port}` };
    }
    if (all('Service').some((s) => s.spec.clusterIP === u.hostname) || /\.svc(\.cluster\.local)?$/.test(u.hostname)) return { error: 'timeout', detail: `${u.hostname} exists only inside the cluster` };
    const hit = route(u.hostname, u.pathname);
    if (!hit) return { status: 404, ms: 1, by: 'ingress', detail: 'no Ingress rule matches this host and path (or no controller serves its class)' };
    const { service } = hit.backend;
    const s = get('Service', service?.name, hit.ingress.metadata.namespace);
    const tls = u.protocol === 'https:' ? tlsOf(hit.ingress, u.hostname) : undefined;
    const extra = { ingress: hit.ingress, service: service?.name, ...(tls ? { tls } : {}) };
    const real = s?.metadata.namespace === hit.ingress.metadata.namespace ? s : null;
    if (!real) return { status: 503, ms: 1, by: 'ingress', detail: `the Ingress names a Service "${service?.name}" that does not exist in ${hit.ingress.metadata.namespace}`, ...extra };
    const p = real.spec.ports.find((x) => (service.port.name !== undefined ? x.name === service.port.name : x.port === service.port.number));
    if (!p) return { status: 503, ms: 1, by: 'ingress', detail: `the Service "${service.name}" has no port ${service.port.name ?? service.port.number}`, ...extra };
    const r = pick(real, p.port);
    if (r.error) return { status: 503, ms: 1, by: 'ingress', detail: r.detail, ...extra };
    const got = askPod(r.pod, r.port, u.pathname);
    if (got.error) return { status: got.error === 'timeout' ? 504 : 502, ms: 1, by: 'ingress', detail: got.detail, ...extra };
    return { ...got, ...extra };
  }
  /** Which certificate answers for a host: the Ingress's Secret, or the controller's own. */
  function tlsOf(ingress, host) {
    const entry = (ingress.spec.tls ?? []).find((t) => (t.hosts ?? []).includes(host));
    if (!entry) return { cert: 'default', detail: `the Ingress has no tls entry for ${host}` };
    const secret = all('Secret').find((s) => s.metadata.name === entry.secretName && s.metadata.namespace === ingress.metadata.namespace);
    return secret?.data?.['tls.crt'] && secret.data['tls.key'] ? { cert: entry.secretName } : { cert: 'default', detail: `there is no TLS Secret "${entry.secretName}" in ${ingress.metadata.namespace}` };
  }

  /** For an app that connects at its start: `{ ok }` or `{ error: 'ENOTFOUND' | 'ECONNREFUSED' }`. */
  function reach(url, pod) {
    let r;
    try {
      r = inside(url, pod);
    } catch {
      return { ok: false, error: 'Invalid URL', detail: `Invalid URL: ${url}` };
    }
    if (r.error) return { ok: false, error: r.error === 'connection refused' ? 'ECONNREFUSED' : r.error, detail: r.detail };
    return { ok: true, status: r.status };
  }

  /** The CPU (millicores) that the current load costs one pod. */
  function cpuLoad(pod) {
    let sum = 0;
    for (const l of loads) {
      const s = get('Service', l.service, l.namespace);
      const list = s?.programmed ?? [];
      if (list.includes(pod)) sum += (l.rps * (pod.status.containers.find((c) => c.def?.port)?.def.cpuPerRequestMs ?? 10)) / list.length;
    }
    return Math.round(sum);
  }

  return {
    syncEndpoints,
    resolve,
    reach,
    cpuLoad,
    route,
    /** `GET url` from a pod or a namespace, or from outside the cluster. */
    get: inside,
    fetch: outside,
    endpoints: (name, ns = home) => get('Service', name, ns)?.endpoints ?? [],
    /** A steady load on a Service, only counted as CPU: `load.rps` can change. */
    load({ service, rps, namespace = home }) {
      const l = { service, rps, namespace };
      loads.push(l);
      return l;
    },
    /** Sends requests at a fixed rate until `stop()`, and counts what callers saw. */
    traffic({ url, rps = 10, from }) {
      const stats = { sent: 0, ok: 0, failed: 0, slowest: 0, errors: {}, failures: [], byPod: {}, startedAt: now() };
      let on = true;
      const fail = (why, detail) => {
        stats.failed++;
        stats.errors[why] = (stats.errors[why] ?? 0) + 1;
        if (stats.failures.length < 500) stats.failures.push({ at: now(), why, detail });
      };
      const send = () => {
        if (!on) return;
        stats.sent++;
        const r = from === undefined ? outside(url) : inside(url, from);
        if (r.error) fail(r.error, r.detail);
        else if (r.by === 'ingress') fail(String(r.status), r.detail);
        else {
          const token = {
            cut(why) {
              token.done = true;
              fail(why, r.pod.metadata.name);
            },
          };
          r.container?.inflight.add(token);
          after(r.ms, () => {
            if (token.done) return;
            r.container?.inflight.delete(token);
            stats.slowest = Math.max(stats.slowest, r.ms);
            if (r.pod) stats.byPod[r.pod.metadata.name] = (stats.byPod[r.pod.metadata.name] ?? 0) + 1;
            if (r.status >= 500) fail(String(r.status), r.pod?.metadata.name);
            else stats.ok++;
            if (r.container) kubelet.settleDrain(r.pod, r.container);
          });
        }
        after(1000 / rps, send);
      };
      after(0, send);
      stats.stop = () => (on = false);
      return stats;
    },
  };
}
