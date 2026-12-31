// The kubelet's side of the model: what happens to a pod once it has a node.
// Images are not real: `options.images` says how each one behaves (how long it
// takes to start, which paths answer what, how much memory it uses, what it
// does on SIGTERM), and this file runs that behaviour against the pod's own
// spec: pulls, volumes, environment, init containers, probes, restarts with
// back-off, OOM kills, CPU throttling and shutdown.
//
// An image: {
//   port, startMs, startCpu,        listens on `port` after startMs (longer when the CPU limit is under startCpu)
//   routes: { '/path': 200 | { status, ms } | (app) => either },   other paths: 404
//   needsEnv: ['X'], boot(app),     a missing variable or a returned { log, code } ends it at the start
//   run: { ms, code | (app) => code, log },   a program that finishes (Jobs, init containers)
//   crashAfterMs, crashLog, memory: '180Mi', memoryAtMs, leakPerMinute: '10Mi',
//   idleCpu: '5m', user: 'root' | 1000 | 'node', shell: false, sigterm: 'ignore' | 'exit' | 'drain',
//   exec(command, app) => exit code, log: ['lines at start'], private: true, pullMs, writes: ['/tmp'] }
import { cpuOf, memoryOf } from './quantity.mjs';

const PAUSE = 500; // the sandbox and network of a new pod
const nextDelay = (n) => Math.min(300, 10 * 2 ** (n - 1)) * 1000;

/** The seconds a "sleep" hook waits: ["sleep","10"], ["sh","-c","sleep 10 && …"]; null when it is not a sleep. */
export function sleepSeconds(command = []) {
  const text = command.join(' ');
  const m = /\bsleep\s+(\d+(?:\.\d+)?)/.exec(text);
  return m ? Number(m[1]) : null;
}

export function createKubelet(api) {
  const { options, now, after, touch, event, get } = api;
  const images = options.images ?? {};
  const down = new Set();
  const imageOf = (ref) => images[ref] ?? images[String(ref).split('@')[0]] ?? null;
  const nodeOf = (pod) => api.nodes.find((n) => n.name === pod.status.nodeName);
  const from = (pod) => `kubelet, ${pod.status.nodeName}`;
  const idOf = (pod) => `${pod.metadata.name}_${pod.metadata.namespace}(${pod.metadata.uid})`;
  let lastIp = 1;

  // ---- What a container can see ----
  const mountsOf = (st) => st.spec.volumeMounts ?? [];
  const volumeOf = (pod, name) => (pod.spec.volumes ?? []).find((v) => v.name === name);
  /** The files of a volume as `{ name: text }`, live objects included. */
  function volumeFiles(pod, v) {
    if (v.configMap) return pod.projected?.[v.name] ?? {};
    if (v.secret) return pod.projected?.[v.name] ?? {};
    if (v.persistentVolumeClaim) return get('PersistentVolumeClaim', v.persistentVolumeClaim.claimName, pod.metadata.namespace)?.volume?.data ?? {};
    return ((pod.emptyDirs ??= {})[v.name] ??= {});
  }
  function locate(pod, st, path) {
    const m = mountsOf(st).filter((x) => path === x.mountPath || path.startsWith(`${x.mountPath.replace(/\/$/, '')}/`)).sort((a, b) => b.mountPath.length - a.mountPath.length)[0];
    if (!m) return { files: (st.layer ??= {}), name: path, mount: null };
    const rest = path.slice(m.mountPath.replace(/\/$/, '').length + 1);
    const inside = path === m.mountPath ? (m.subPath ?? '') : [m.subPath, rest].filter(Boolean).join('/');
    return { files: volumeFiles(pod, volumeOf(pod, m.name)), name: inside, mount: m };
  }
  const readFile = (pod, st, path) => {
    const l = locate(pod, st, path);
    return l.files[l.name];
  };
  function writeFile(pod, st, path, text) {
    const l = locate(pod, st, path);
    if (!l.mount && st.spec.securityContext?.readOnlyRootFilesystem) return `EROFS: read-only file system, open '${path}'`;
    if (l.mount?.readOnly) return `EROFS: read-only file system, open '${path}'`;
    l.files[l.name] = text;
    return null;
  }

  /** The variables a container starts with, or `{ error }` in the kubelet's words. */
  function envOf(pod, c) {
    const env = {};
    const ns = pod.metadata.namespace;
    const load = (kind, ref) => {
      const o = get(kind, ref.name, ns);
      if (!o) return ref.optional ? {} : { error: `${kind.toLowerCase()} "${ref.name}" not found` };
      const data = kind === 'Secret' ? Object.fromEntries(Object.entries(o.data ?? {}).map(([k, v]) => [k, Buffer.from(v, 'base64').toString('utf8')])) : { ...o.data };
      return { data };
    };
    for (const src of c.envFrom ?? []) {
      const r = src.configMapRef ? load('ConfigMap', src.configMapRef) : src.secretRef ? load('Secret', src.secretRef) : {};
      if (r.error) return r;
      for (const [k, v] of Object.entries(r.data ?? {})) env[`${src.prefix ?? ''}${k}`] = v;
    }
    for (const v of c.env ?? []) {
      const f = v.valueFrom;
      if (!f) {
        env[v.name] = String(v.value ?? '').replace(/\$\(([A-Za-z_][\w.-]*)\)/g, (all, n) => env[n] ?? all);
        continue;
      }
      const key = f.configMapKeyRef ?? f.secretKeyRef;
      if (key) {
        const kind = f.configMapKeyRef ? 'ConfigMap' : 'Secret';
        const r = load(kind, key);
        if (r.error) return r;
        if (r.data?.[key.key] === undefined) {
          if (key.optional) continue;
          return { error: `couldn't find key ${key.key} in ${kind} ${ns}/${key.name}` };
        }
        env[v.name] = r.data[key.key];
      } else if (f.fieldRef) {
        const p = f.fieldRef.fieldPath;
        const label = /^metadata\.labels\['(.+)'\]$/.exec(p);
        env[v.name] = label ? (pod.metadata.labels[label[1]] ?? '') : ({ 'metadata.name': pod.metadata.name, 'metadata.namespace': ns, 'metadata.uid': pod.metadata.uid, 'spec.nodeName': pod.status.nodeName, 'status.podIP': pod.status.podIP, 'spec.serviceAccountName': pod.spec.serviceAccountName })[p] ?? '';
      }
    }
    return { env };
  }

  /** What an image's functions are given. */
  const appOf = (pod, st) => ({
    env: st.env ?? {},
    command: st.spec.command,
    args: st.spec.args,
    pod: pod.metadata.name,
    labels: pod.metadata.labels,
    now: now(),
    sinceStart: st.state.startedAt === undefined ? 0 : now() - st.state.startedAt,
    up: (name) => !down.has(name),
    file: (path) => readFile(pod, st, path),
    write: (path, text) => writeFile(pod, st, path, text),
    /** Whether a host name resolves from this pod, and whether something answers there. */
    reach: (url) => api.network.reach(url, pod),
  });

  // ---- Volumes ----
  function mountProblem(pod) {
    const ns = pod.metadata.namespace;
    const projected = {};
    for (const v of pod.spec.volumes ?? []) {
      const ref = v.configMap ? ['ConfigMap', v.configMap.name, v.configMap] : v.secret ? ['Secret', v.secret.secretName, v.secret] : null;
      if (ref) {
        const [kind, name, src] = ref;
        const o = get(kind, name, ns);
        if (!o && !src.optional) return ['FailedMount', `MountVolume.SetUp failed for volume "${v.name}" : ${kind.toLowerCase()} "${name}" not found`];
        const data = Object.fromEntries(Object.entries(o?.data ?? {}).map(([k, x]) => [k, kind === 'Secret' ? Buffer.from(x, 'base64').toString('utf8') : x]));
        if (src.items) {
          const missing = src.items.find((i) => data[i.key] === undefined);
          if (missing) return ['FailedMount', `MountVolume.SetUp failed for volume "${v.name}" : references non-existent ${kind === 'Secret' ? 'secret' : 'config'} key: ${missing.key}`];
          projected[v.name] = Object.fromEntries(src.items.map((i) => [i.path, data[i.key]]));
        } else projected[v.name] = data;
      }
      const claim = v.persistentVolumeClaim?.claimName;
      if (claim) {
        const c = get('PersistentVolumeClaim', claim, ns);
        const single = c.spec.accessModes.every((m) => m !== 'ReadWriteMany' && m !== 'ReadOnlyMany');
        const other = api.all('Pod').find((p) => p !== pod && !api.finished(p) && p.metadata.namespace === ns && p.status.nodeName && p.status.nodeName !== pod.status.nodeName && p.attached?.has(claim));
        if (single && other) return ['FailedAttachVolume', `Multi-Attach error for volume "${c.volume.name}" Volume is already used by pod(s) ${other.metadata.name}`];
        (pod.attached ??= new Set()).add(claim);
      }
    }
    pod.projected ??= projected;
    pod.latest = projected;
    return null;
  }

  // ---- Starting ----
  const statusOf = (spec, init) => ({ name: spec.name, spec, init, sidecar: init && spec.restartPolicy === 'Always', state: { kind: 'waiting', reason: 'ContainerCreating' }, last: null, restarts: 0, crashes: 0, ready: false, started: false, logs: [], previousLogs: null, gen: 0, timers: [], inflight: new Set(), accepting: false });

  function admit(pod) {
    pod.status.startTime = now();
    pod.status.initContainers = (pod.spec.initContainers ?? []).map((c) => statusOf(c, true));
    pod.status.containers = pod.spec.containers.map((c) => statusOf(c, false));
    if (pod.status.initContainers.length) for (const s of pod.status.containers) s.state.reason = 'PodInitializing';
    after(PAUSE, () => prepare(pod));
  }
  function prepare(pod) {
    if (pod.deleting || pod.lost || pod.prepared) return;
    const problem = mountProblem(pod);
    if (problem) {
      if (pod.blocked !== problem[1]) {
        pod.blocked = problem[1];
        event(pod, 'Warning', problem[0], problem[1], problem[0] === 'FailedMount' ? from(pod) : 'attachdetach-controller');
      }
      return;
    }
    pod.prepared = true;
    pod.blocked = null;
    pod.status.podIP = `10.244.${api.nodes.findIndex((n) => n.name === pod.status.nodeName) + 1}.${++lastIp}`;
    advance(pod);
    touch();
  }
  /** Starts the next init container, or the app containers when they are done. */
  function advance(pod) {
    if (pod.deleting) return;
    for (const s of pod.status.initContainers) {
      const done = s.sidecar ? s.started : s.state.kind === 'terminated' && s.state.exitCode === 0;
      if (done) continue;
      if (s.gen === 0) create(pod, s);
      return;
    }
    for (const s of pod.status.containers) if (s.gen === 0) create(pod, s);
  }

  const wait = (s, reason, message) => (s.state = { kind: 'waiting', reason, message });
  const timer = (s, ms, fn) => {
    const gen = s.gen;
    s.timers.push(after(ms, () => s.gen === gen && fn()));
  };

  function create(pod, s) {
    s.gen++;
    s.timers = [];
    pull(pod, s, 0);
  }
  function pull(pod, s, tries) {
    const { image, imagePullPolicy } = s.spec;
    const node = nodeOf(pod);
    const def = imageOf(image);
    if (def && node.images.has(image) && imagePullPolicy !== 'Always') {
      event(pod, 'Normal', 'Pulled', `Container image "${image}" already present on machine and can be accessed by the pod`, from(pod));
      return configure(pod, s, def);
    }
    if (imagePullPolicy === 'Never') {
      wait(s, 'ErrImageNeverPull', `Container image "${image}" is not present with pull policy of Never`);
      event(pod, 'Warning', 'ErrImageNeverPull', s.state.message, from(pod));
      return touch();
    }
    event(pod, 'Normal', 'Pulling', `Pulling image "${image}"`, from(pod));
    const allowed = !def?.private || (pod.spec.imagePullSecrets ?? []).some((r) => {
      const secret = get('Secret', r.name, pod.metadata.namespace);
      return secret && /docker(cfg|configjson)$/.test(secret.type);
    });
    if (def && allowed) {
      const ms = node.images.has(image) ? 300 : (def.pullMs ?? 2000);
      timer(s, ms, () => {
        node.images.add(image);
        event(pod, 'Normal', 'Pulled', `Successfully pulled image "${image}" in ${ms / 1000}s (${ms / 1000}s including waiting). Image size: ${def.sizeMb ?? 62}000000 bytes.`, from(pod));
        configure(pod, s, def);
        touch();
      });
      return;
    }
    timer(s, 800, () => {
      const why = def
        ? `failed to pull and unpack image "${image}": failed to resolve reference "${image}": failed to authorize: failed to fetch anonymous token: unexpected status from GET request: 401 Unauthorized`
        : `rpc error: code = NotFound desc = failed to pull and unpack image "${image}": failed to resolve reference "${image}": ${image}: not found`;
      event(pod, 'Warning', 'Failed', `Failed to pull image "${image}": ${why}`, from(pod));
      event(pod, 'Warning', 'Failed', 'Error: ErrImagePull', from(pod));
      wait(s, 'ErrImagePull', why);
      touch();
      const delay = nextDelay(tries + 1);
      timer(s, 1000, () => {
        wait(s, 'ImagePullBackOff', `Back-off pulling image "${image}": ErrImagePull: ${why}`);
        event(pod, 'Normal', 'BackOff', `Back-off pulling image "${image}"`, from(pod));
        event(pod, 'Warning', 'Failed', 'Error: ImagePullBackOff', from(pod));
        touch();
      });
      timer(s, delay, () => pull(pod, s, tries + 1));
    });
  }

  function configProblem(pod, s, def) {
    const r = envOf(pod, s.spec);
    if (r.error) return r.error;
    const sc = { ...pod.spec.securityContext, ...s.spec.securityContext };
    if (sc.runAsNonRoot) {
      const user = sc.runAsUser ?? def.user ?? 'root';
      if (user === 0 || user === 'root') return sc.runAsUser === 0 ? "container's runAsUser breaks non-root policy" : 'container has runAsNonRoot and image will run as root';
      if (typeof user !== 'number') return `container has runAsNonRoot and image has non-numeric user (${user}), cannot verify user is non-root`;
    }
    s.env = r.env;
    return null;
  }
  function configure(pod, s, def) {
    s.def = def;
    const problem = configProblem(pod, s, def);
    if (problem) {
      if (s.state.message !== problem) event(pod, 'Warning', 'Failed', `Error: ${problem}`, from(pod));
      wait(s, 'CreateContainerConfigError', problem);
      s.config = true; // tried again whenever something changes
      return touch();
    }
    s.config = false;
    start(pod, s, def);
  }

  function log(s, line) {
    s.logs.push(line);
    if (s.logs.length > 200) s.logs.shift();
  }

  const limitOf = (s, what) => {
    const q = s.spec.resources?.limits?.[what];
    return q === undefined ? null : what === 'cpu' ? cpuOf(q) : memoryOf(q);
  };
  /** How many times slower a container runs because of its CPU limit. */
  const slowdown = (pod, s) => {
    const limit = limitOf(s, 'cpu');
    return limit ? Math.max(1, cpuDemand(pod, s) / limit) : 1;
  };
  const cpuDemand = (pod, s) => cpuOf(s.def?.idleCpu ?? '5m') + (s.def?.port ? api.network.cpuLoad(pod) : 0) + (s.def?.busyCpu ? cpuOf(s.def.busyCpu) : 0);

  function start(pod, s, def) {
    s.state = { kind: 'running', startedAt: now() };
    s.layer = {};
    s.accepting = true;
    s.started = false;
    s.probes = {};
    if (s.restarts || s.last) s.previousLogs = s.logs;
    s.logs = [];
    event(pod, 'Normal', 'Created', 'Container created', from(pod));
    event(pod, 'Normal', 'Started', 'Container started', from(pod));
    const app = () => appOf(pod, s);
    for (const l of def.log ?? []) log(s, l);

    const missing = (def.needsEnv ?? []).find((k) => !s.env[k]);
    if (missing) {
      timer(s, 300, () => {
        log(s, `Error: Missing required environment variable ${missing}`);
        log(s, '    at loadConfig (file:///app/dist/config.js:12:11)');
        exit(pod, s, 1);
      });
    } else if (def.run) {
      const ms = typeof def.run.ms === 'function' ? def.run.ms(app()) : def.run.ms;
      timer(s, ms, () => {
        const code = typeof def.run.code === 'function' ? def.run.code(app()) : (def.run.code ?? 0);
        for (const l of [def.run.log].flat().filter(Boolean)) log(s, typeof l === 'function' ? l(app()) : l);
        exit(pod, s, code);
      });
    } else {
      const limit = limitOf(s, 'cpu');
      const factor = def.startCpu && limit ? Math.max(1, cpuOf(def.startCpu) / limit) : 1;
      s.listenAt = now() + (def.startMs ?? 1000) * factor;
      timer(s, s.listenAt - now(), () => {
        const stop = def.boot?.(app());
        const ro = s.spec.securityContext?.readOnlyRootFilesystem && (def.writes ?? []).find((p) => !locate(pod, s, `${p}/x`).mount);
        const end = stop ?? (ro ? { log: `Error: EROFS: read-only file system, open '${ro}/x'`, code: 1 } : null);
        if (end) {
          for (const l of [end.log].flat()) log(s, l);
          return exit(pod, s, end.code ?? 1);
        }
        if (def.port) log(s, `listening on :${def.port}`);
        if (def.crashAfterMs) timer(s, def.crashAfterMs, () => {
          for (const l of [def.crashLog ?? 'Error: unexpected failure'].flat()) log(s, l);
          exit(pod, s, def.crashCode ?? 1);
        });
      });
    }
    const oom = oomAfter(s, def);
    if (oom !== null) timer(s, oom, () => exit(pod, s, 137, 'OOMKilled'));

    const { startupProbe, livenessProbe, readinessProbe } = s.spec;
    const rest = () => {
      s.started = true;
      if (livenessProbe) probe(pod, s, 'liveness', livenessProbe);
      if (readinessProbe) probe(pod, s, 'readiness', readinessProbe);
      else s.ready = true;
      if (s.sidecar) advance(pod);
      refresh(pod);
    };
    s.ready = false;
    if (startupProbe) probe(pod, s, 'startup', startupProbe, rest);
    else rest();
    refresh(pod);
  }

  // ---- Memory ----
  const memoryNow = (s, at = now()) => {
    const def = s.def;
    if (s.state.kind !== 'running' || !def) return 0;
    const top = memoryOf(def.memory ?? '40Mi');
    const ramp = def.memoryAtMs ?? 5000;
    const t = at - s.state.startedAt;
    return Math.min(1, t / ramp) * top + (def.leakPerMinute ? (memoryOf(def.leakPerMinute) * t) / 60_000 : 0);
  };
  /** When a container that starts now goes over its memory limit, in ms, or null. */
  function oomAfter(s, def) {
    const limit = limitOf(s, 'memory');
    if (limit === null) return null;
    const top = memoryOf(def.memory ?? '40Mi');
    const ramp = def.memoryAtMs ?? 5000;
    const leak = def.leakPerMinute ? memoryOf(def.leakPerMinute) / 60_000 : 0;
    const during = limit / (top / ramp + leak);
    if (during < ramp) return Math.ceil(during);
    return leak ? Math.ceil((limit - top) / leak) : null;
  }

  // ---- Probes ----
  const portOf = (s, port) => (typeof port === 'number' ? port : /^\d+$/.test(port) ? Number(port) : ((s.spec.ports ?? []).find((p) => p.name === port)?.containerPort ?? null));
  const listening = (s, port) => s.state.kind === 'running' && s.accepting && s.def?.port === port && now() >= s.listenAt && !s.lost;
  /** One HTTP request to a container, answered at once: `{ error }` or `{ status, ms }`. */
  function http(pod, s, path) {
    const clean = String(path || '/').split('?')[0];
    const { routes = {} } = s.def;
    let r = routes[clean] ?? routes['*'] ?? (clean === '/' ? 200 : 404);
    if (typeof r === 'function') r = r(appOf(pod, s));
    if (typeof r === 'number') r = { status: r };
    return { status: r.status ?? 200, ms: (r.ms ?? s.def.requestMs ?? 20) * slowdown(pod, s) };
  }
  function ask(pod, s, p) {
    if (p.exec) {
      const command = p.exec.command ?? [];
      const shell = /(^|\/)(sh|bash)$/.test(command[0] ?? '');
      if (s.def.shell === false && shell) return { ok: false, output: `command "${command.join(' ')}" failed: exec: "${command[0]}": stat ${command[0]}: no such file or directory` };
      const code = s.def.exec ? Number(s.def.exec(command, { ...appOf(pod, s), listening: now() >= (s.listenAt ?? 0) })) : now() >= (s.listenAt ?? 0) ? 0 : 1;
      return code === 0 ? { ok: true } : { ok: false, output: `command "${command.join(' ')}" exited with code ${code}` };
    }
    const target = p.httpGet ?? p.tcpSocket ?? p.grpc;
    const port = portOf(s, target.port);
    const host = `${pod.status.podIP}:${port ?? target.port}`;
    const url = `http://${host}${target.path ?? '/'}`;
    if (port === null) return { ok: false, output: `couldn't find port: ${target.port}` };
    if (!listening(s, port)) return { ok: false, output: p.httpGet ? `Get "${url}": dial tcp ${host}: connect: connection refused` : `dial tcp ${host}: connect: connection refused` };
    if (!p.httpGet) return { ok: true };
    const r = http(pod, s, target.path);
    if (r.ms > p.timeoutSeconds * 1000) return { ok: false, output: `Get "${url}": context deadline exceeded (Client.Timeout exceeded while awaiting headers)` };
    return r.status >= 200 && r.status < 400 ? { ok: true } : { ok: false, output: `HTTP probe failed with statuscode: ${r.status}` };
  }
  const NAMES = { liveness: 'Liveness', readiness: 'Readiness', startup: 'Startup' };
  function probe(pod, s, kind, p, done) {
    const st = (s.probes[kind] = { oks: 0, fails: 0 });
    const tick = () => {
      if (s.state.kind !== 'running' || s.stopping) return;
      const r = ask(pod, s, p);
      if (r.ok) {
        st.oks++;
        st.fails = 0;
      } else {
        st.fails++;
        st.oks = 0;
        event(pod, 'Warning', 'Unhealthy', `${NAMES[kind]} probe failed: ${r.output}`, from(pod));
      }
      if (kind === 'startup' && st.oks >= 1) return void done();
      if (kind === 'readiness') {
        const ready = s.ready ? st.fails < p.failureThreshold : st.oks >= p.successThreshold;
        if (ready !== s.ready) {
          s.ready = ready;
          refresh(pod);
        }
      } else if (st.fails >= p.failureThreshold) {
        event(pod, 'Normal', 'Killing', `Container ${s.name} failed ${kind} probe, will be restarted`, from(pod));
        const grace = p.terminationGracePeriodSeconds ?? pod.spec.terminationGracePeriodSeconds;
        stop(pod, s, grace * 1000);
        return;
      }
      timer(s, p.periodSeconds * 1000, tick);
    };
    const first = s.state.startedAt + p.initialDelaySeconds * 1000 - now();
    timer(s, Math.max(0, first), tick);
  }

  // ---- Stopping ----
  /** The preStop hook, SIGTERM, and SIGKILL when the grace period is over. */
  function stop(pod, s, graceMs) {
    if (s.stopping || s.state.kind !== 'running') return;
    s.stopping = true;
    const hook = s.spec.lifecycle?.preStop;
    const deadline = now() + graceMs;
    let hookMs = 0;
    if (hook?.sleep) hookMs = hook.sleep.seconds * 1000;
    else if (hook?.exec) {
      const command = hook.exec.command ?? [];
      const noShell = s.def.shell === false; // a distroless image has no sh and no sleep
      if (noShell) event(pod, 'Warning', 'FailedPreStopHook', 'PreStopHook failed', from(pod));
      else hookMs = (sleepSeconds(command) ?? 0) * 1000;
    }
    const kill = Math.max(deadline, now() + Math.min(hookMs, graceMs) + 2000); // the kubelet leaves at least 2 s for SIGTERM
    timer(s, Math.min(hookMs, graceMs), () => {
      const mode = typeof s.def.sigterm === 'function' ? s.def.sigterm(appOf(pod, s)) : (s.def.sigterm ?? 'ignore');
      if (s.def.run) return exit(pod, s, 143);
      if (mode === 'exit') return exit(pod, s, 143);
      if (mode === 'drain') {
        log(s, 'SIGTERM received, closing the server');
        s.accepting = false;
        s.draining = true;
        settleDrain(pod, s);
        touch();
      }
    });
    timer(s, kill - now(), () => exit(pod, s, 137));
  }
  function settleDrain(pod, s) {
    if (s.draining && !s.inflight.size) timer(s, s.def.closeMs ?? 50, () => s.inflight.size === 0 && exit(pod, s, 0));
  }

  function exit(pod, s, code, reason) {
    if (s.state.kind !== 'running') return;
    const startedAt = s.state.startedAt;
    for (const t of s.timers) t.cancel();
    s.timers = [];
    s.gen++;
    for (const r of [...s.inflight]) r.cut(code === 137 ? 'socket hang up (the process was killed)' : 'socket hang up (the process exited)');
    s.inflight.clear();
    s.accepting = false;
    s.draining = false;
    s.stopping = false;
    s.ready = false;
    s.started = false;
    s.state = { kind: 'terminated', exitCode: code, reason: reason ?? (code === 0 ? 'Completed' : 'Error'), startedAt, finishedAt: now() };
    s.exits = [...(s.exits ?? []), s.state];
    if (pod.deleting) return finish(pod);
    const policy = s.sidecar ? 'Always' : s.init ? (pod.spec.restartPolicy === 'Never' ? 'Never' : 'OnFailure') : pod.spec.restartPolicy;
    if (policy === 'Always' || (policy === 'OnFailure' && code !== 0)) {
      s.last = s.state;
      if (now() - startedAt >= 600_000) s.crashes = 0;
      const again = () => {
        s.restarts++;
        create(pod, s);
        touch();
      };
      if (s.crashes === 0) timer(s, 0, again); // the first restart is at once
      else {
        const delay = nextDelay(s.crashes);
        const text = `back-off ${delay < 60_000 ? `${delay / 1000}s` : `${Math.floor(delay / 60_000)}m${(delay % 60_000) / 1000}s`} restarting failed container=${s.name} pod=${idOf(pod)}`;
        wait(s, 'CrashLoopBackOff', text);
        event(pod, 'Warning', 'BackOff', `Back-off restarting failed container ${s.name} in pod ${idOf(pod)}`, from(pod));
        timer(s, delay, again);
      }
      s.crashes++;
    } else if (s.init && code === 0) advance(pod);
    refresh(pod);
  }

  /** Works out the pod's phase and readiness after something changed. */
  function refresh(pod) {
    const { status } = pod;
    const list = status.containers;
    const inits = status.initContainers ?? [];
    const failedInit = inits.find((s) => !s.sidecar && s.state.kind === 'terminated' && s.state.exitCode !== 0 && pod.spec.restartPolicy === 'Never');
    const ended = list.length && list.every((s) => s.state.kind === 'terminated');
    if (!pod.deleting) {
      if (failedInit) status.phase = 'Failed';
      else if (ended && !list.some((s) => s.timers.length)) {
        status.phase = list.every((s) => s.state.exitCode === 0) ? 'Succeeded' : 'Failed';
        for (const s of inits) if (s.sidecar) stop(pod, s, pod.spec.terminationGracePeriodSeconds * 1000);
      } else if (list.some((s) => s.state.kind === 'running' || s.last)) status.phase = 'Running';
    }
    const ready = status.phase === 'Running' && [...list, ...inits.filter((s) => s.sidecar)].every((s) => s.state.kind === 'running' && s.ready);
    if (ready !== Boolean(status.ready)) {
      status.ready = ready;
      status.readySince = ready ? now() : null;
      if (ready) status.everReady = true;
    }
    touch();
  }

  /** Deletes a pod the way the API server and the kubelet do it together. */
  function terminate(pod, graceSeconds = pod.spec.terminationGracePeriodSeconds) {
    if (pod.deleting) return;
    pod.deleting = { at: now(), grace: graceSeconds };
    touch();
    const all = [...(pod.status.initContainers ?? []), ...pod.status.containers];
    const running = all.filter((s) => s.state.kind === 'running');
    for (const s of all) if (!running.includes(s)) {
      s.gen++;
      for (const t of s.timers) t.cancel();
    }
    if (pod.lost) return void (pod.deleting.stuck = true);
    if (!running.length) return finish(pod);
    const main = running.filter((s) => !s.sidecar);
    for (const s of main.length ? main : running) {
      event(pod, 'Normal', 'Killing', `Stopping container ${s.name}`, from(pod));
      stop(pod, s, graceSeconds * 1000);
    }
  }
  function finish(pod) {
    const all = [...(pod.status.initContainers ?? []), ...pod.status.containers];
    const running = all.filter((s) => s.state.kind === 'running');
    if (running.length) {
      // Sidecars stop last, once every app container is gone.
      if (running.every((s) => s.sidecar)) for (const s of running) stop(pod, s, Math.max(0, pod.deleting.at + pod.deleting.grace * 1000 - now()));
      return;
    }
    pod.gone = { at: now(), took: now() - pod.deleting.at, exits: Object.fromEntries(all.map((s) => [s.name, s.state.exitCode])) };
    api.history.push(pod);
    api.drop(pod);
  }
  /** A node that died: its containers answer nothing any more, and nobody tells the cluster. */
  function lose(pod) {
    pod.lost = true;
    for (const s of [...(pod.status.initContainers ?? []), ...pod.status.containers]) {
      s.lost = true;
      for (const t of s.timers) t.cancel();
      s.gen++;
      for (const r of [...s.inflight]) r.cut('timeout (the node is gone)');
      s.inflight.clear();
    }
  }

  /** Retries what waits for an object: mounts and environment. */
  function syncAll() {
    for (const pod of api.all('Pod')) {
      if (!pod.status.nodeName || pod.deleting || pod.lost) continue;
      if (!pod.prepared && pod.blocked) prepare(pod);
      for (const s of [...(pod.status.initContainers ?? []), ...pod.status.containers]) if (s.config && !configProblem(pod, s, s.def)) configure(pod, s, s.def);
      if (pod.prepared && !pod.refreshing && (pod.spec.volumes ?? []).some((v) => v.configMap || v.secret)) {
        const problem = mountProblem(pod);
        if (!problem && JSON.stringify(pod.latest) !== JSON.stringify(pod.projected)) {
          pod.refreshing = true; // the kubelet looks at mounted ConfigMaps about once a minute
          after(60_000, () => {
            pod.refreshing = false;
            mountProblem(pod);
            pod.projected = pod.latest;
            touch();
          });
        }
      }
    }
  }

  return {
    admit,
    terminate,
    lose,
    syncAll,
    isReady: (pod) => Boolean(pod.status.ready) && !pod.status.nodeLost,
    http,
    listening,
    settleDrain,
    imageOf,
    /** CPU (millicores) or memory (bytes) in use, one container or all of them. */
    usage(pod, what, container) {
      return pod.status.containers.filter((s) => s.state.kind === 'running' && (!container || s.name === container)).reduce((n, s) => {
        if (what === 'memory') return n + memoryNow(s);
        const limit = limitOf(s, 'cpu');
        const demand = cpuDemand(pod, s);
        return n + (limit ? Math.min(limit, demand) : demand);
      }, 0);
    },
    slowdown,
    /** Takes something outside the cluster down, or brings it back ("postgres"). */
    setDown: (name, isDown = true) => (isDown ? down.add(name) : down.delete(name)),
    isUp: (name) => !down.has(name),
    write: (pod, path, text, container) => writeFile(pod, pod.status.containers.find((s) => !container || s.name === container), path, text),
    read: (pod, path, container) => readFile(pod, pod.status.containers.find((s) => !container || s.name === container), path),
  };
}
