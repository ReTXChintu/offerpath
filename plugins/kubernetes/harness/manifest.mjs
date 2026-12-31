// Manifests as `kubectl apply` and the API server take them: read, checked
// against the real schema, checked by the API server's own rules (the ones a
// learner meets), then given their defaults. Every problem has the words
// kubectl prints and the line in the editor.
import { KINDS, groupOf, kindInfo } from './kinds.mjs';
import { cpuOf, formatCpu, formatMemory, memoryOf, parseQuantity } from './quantity.mjs';
import { checkShape, closest, loadSchemas, pathText } from './schema.mjs';
import { parseSchedule } from './cron.mjs';

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const LABEL = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;
const SUBDOMAIN = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;
const LABEL_MSG = "a lowercase RFC 1123 label must consist of lower case alphanumeric characters or '-', and must start and end with an alphanumeric character (e.g. 'my-name',  or '123-abc')";
const SUBDOMAIN_MSG = "a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com')";
const DNS1035_MSG = "a DNS-1035 label must consist of lower case alphanumeric characters or '-', start with an alphabetic character, and end with an alphanumeric character (e.g. 'my-name',  or 'abc-123')";
const PORT_NAME = /^(?=.*[a-z])[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

/** Does a label selector (matchLabels + matchExpressions) match these labels? */
export function selects(selector, labels = {}) {
  if (!selector) return false;
  for (const [k, v] of Object.entries(selector.matchLabels ?? {})) if (labels[k] !== v) return false;
  return (selector.matchExpressions ?? []).every((e) => matchesExpression(e, labels));
}
export function matchesExpression({ key, operator, values = [] }, labels) {
  const has = Object.hasOwn(labels, key);
  if (operator === 'In') return has && values.includes(labels[key]);
  if (operator === 'NotIn') return !has || !values.includes(labels[key]);
  if (operator === 'Exists') return has;
  if (operator === 'DoesNotExist') return !has;
  if (operator === 'Gt') return has && Number(labels[key]) > Number(values[0]);
  if (operator === 'Lt') return has && Number(labels[key]) < Number(values[0]);
  return false;
}

// ---- The API server's rules ------------------------------------------------

/** Field errors in the API server's words. */
function collector() {
  const errors = [];
  const add = (path, body, hint) => errors.push({ path, message: `${pathText(path)}: ${body}`, ...(hint ? { hint } : {}) });
  const shown = (v) => JSON.stringify(v);
  return {
    errors,
    required: (path, detail, hint) => add(path, `Required value${detail ? `: ${detail}` : ''}`, hint),
    invalid: (path, value, detail, hint) => add(path, `Invalid value: ${shown(value)}: ${detail}`, hint),
    unsupported: (path, value, ok) =>
      add(path, `Unsupported value: ${shown(value)}: supported values: ${ok.map((s) => `"${s}"`).join(', ')}`),
    notFound: (path, value) => add(path, `Not found: ${shown(value)}`),
    forbidden: (path, detail) => add(path, `Forbidden: ${detail}`),
    duplicate: (path, value) => add(path, `Duplicate value: ${shown(value)}`),
  };
}

function requiredBySchema(schemas, name, data, e, path = [], skip = new Set()) {
  const walk = (schema, value, at) => {
    if (value === null || value === undefined) return;
    if (schema.$ref) return walk(schemas.definitions[schema.$ref] ?? {}, value, at);
    if (schema.properties && isMap(value)) {
      for (const k of schema.required ?? [])
        if ((value[k] === undefined || value[k] === null || value[k] === '') && !skip.has(pathText([...at, k]))) e.required([...at, k], k === 'pathType' ? 'pathType must be specified' : '');
      for (const [k, v] of Object.entries(value)) if (schema.properties[k]) walk(schema.properties[k], v, [...at, k]);
    } else if (schema.items && Array.isArray(value)) value.forEach((v, i) => walk(schema.items, v, [...at, i]));
    else if (schema.additionalProperties && isMap(value))
      for (const [k, v] of Object.entries(value)) walk(schema.additionalProperties, v, [...at, k]);
  };
  walk({ $ref: name }, data, path);
}

const nonNegative = (e, path, v) => {
  if (typeof v === 'number' && v < 0) e.invalid(path, v, 'must be greater than or equal to 0');
};
const port = (e, path, v) => {
  if (typeof v === 'number' && (v < 1 || v > 65535)) e.invalid(path, v, 'must be between 1 and 65535, inclusive');
  if (typeof v === 'string' && !PORT_NAME.test(v))
    e.invalid(path, v, 'must contain only alphanumeric characters (a-z, 0-9), and hyphens (-)');
  if (typeof v === 'string' && v.length > 15) e.invalid(path, v, 'must be no more than 15 characters');
};

function validateSelector(e, path, selector) {
  (selector?.matchExpressions ?? []).forEach((x, i) => {
    const at = [...path, 'matchExpressions', i];
    if (!['In', 'NotIn', 'Exists', 'DoesNotExist'].includes(x.operator))
      e.invalid([...at, 'operator'], x.operator, 'not a valid selector operator');
    else if (['In', 'NotIn'].includes(x.operator) && !x.values?.length)
      e.required([...at, 'values'], "must be specified when `operator` is 'In' or 'NotIn'");
  });
}

function validateLabels(e, path, labels) {
  for (const [k, v] of Object.entries(labels ?? {}))
    if (typeof v === 'string' && (v.length > 63 || (v !== '' && !/^[A-Za-z0-9]([-A-Za-z0-9_.]*[A-Za-z0-9])?$/.test(v))))
      e.invalid([...path, k], v, "a valid label must be an empty string or consist of alphanumeric characters, '-', '_' or '.', and must start and end with an alphanumeric character (e.g. 'MyValue',  or 'my_value',  or '12345')");
}

function validateProbe(e, path, probe, kind) {
  if (!probe) return;
  const handlers = ['httpGet', 'tcpSocket', 'exec', 'grpc'].filter((h) => probe[h] !== undefined && probe[h] !== null);
  if (!handlers.length) e.required(path, 'must specify a handler type');
  if (handlers.length > 1) e.forbidden([...path, handlers[1]], 'may not specify more than 1 handler type');
  if (probe.httpGet) port(e, [...path, 'httpGet', 'port'], probe.httpGet.port);
  for (const k of ['initialDelaySeconds', 'timeoutSeconds', 'periodSeconds', 'successThreshold', 'failureThreshold'])
    nonNegative(e, [...path, k], probe[k]);
  if (kind !== 'readinessProbe' && probe.successThreshold !== undefined && probe.successThreshold !== 1 && probe.successThreshold !== 0)
    e.invalid([...path, 'successThreshold'], probe.successThreshold, 'must be 1');
}

function validateResources(e, path, resources) {
  const { requests = {}, limits = {} } = resources ?? {};
  for (const [set, name] of [[limits, 'limits'], [requests, 'requests']])
    for (const [k, v] of Object.entries(set ?? {})) {
      if (!['cpu', 'memory', 'ephemeral-storage'].includes(k) && !k.startsWith('hugepages-') && !k.includes('/')) {
        const guess = closest(k, ['cpu', 'memory', 'ephemeral-storage']);
        e.invalid([...path, name, k], k, 'must be a standard resource type or fully qualified', guess ? `did you mean "${guess}"?` : undefined);
      }
      if (parseQuantity(v) < 0) e.invalid([...path, name, k], String(v), 'must be greater than or equal to 0');
    }
  for (const [k, v] of Object.entries(requests ?? {}))
    if (limits?.[k] !== undefined && parseQuantity(v) > parseQuantity(limits[k]))
      e.invalid([...path, 'requests'], String(v), `must be less than or equal to ${k} limit of ${limits[k]}`);
}

/** A pod spec: containers, probes, volumes, scheduling. `restart` lists the allowed restart policies. */
function validatePodSpec(e, path, spec, { restart, ownerKind } = {}) {
  if (!isMap(spec)) return e.required([...path, 'containers'], '');
  if (!Array.isArray(spec.containers) || !spec.containers.length) e.required([...path, 'containers'], '');
  const volumes = new Set();
  (spec.volumes ?? []).forEach((v, i) => {
    const at = [...path, 'volumes', i];
    if (v?.name) {
      if (volumes.has(v.name)) e.duplicate([...at, 'name'], v.name);
      volumes.add(v.name);
      if (!LABEL.test(v.name)) e.invalid([...at, 'name'], v.name, LABEL_MSG);
    }
    if (isMap(v) && Object.keys(v).length < 2) e.required(at, 'must specify a volume type');
  });
  for (const c of spec.volumeClaims ?? []) volumes.add(c);
  const names = new Set();
  const container = (c, at, init) => {
    if (!isMap(c)) return;
    if (c.name) {
      if (!LABEL.test(c.name)) e.invalid([...at, 'name'], c.name, LABEL_MSG);
      if (names.has(c.name)) e.duplicate([...at, 'name'], c.name);
      names.add(c.name);
    }
    if (!c.image) e.required([...at, 'image'], '');
    if (c.imagePullPolicy && !['Always', 'IfNotPresent', 'Never'].includes(c.imagePullPolicy))
      e.unsupported([...at, 'imagePullPolicy'], c.imagePullPolicy, ['Always', 'IfNotPresent', 'Never']);
    const portNames = new Set();
    (c.ports ?? []).forEach((p, i) => {
      port(e, [...at, 'ports', i, 'containerPort'], p?.containerPort);
      if (p?.name) {
        port(e, [...at, 'ports', i, 'name'], p.name);
        if (portNames.has(p.name)) e.duplicate([...at, 'ports', i, 'name'], p.name);
        portNames.add(p.name);
      }
    });
    (c.env ?? []).forEach((v, i) => {
      const from = v?.valueFrom;
      if (!from) return;
      const sources = Object.keys(from).filter((k) => from[k]);
      if (!sources.length)
        e.invalid([...at, 'env', i, 'valueFrom'], '', 'must specify one of: `fieldRef`, `resourceFieldRef`, `configMapKeyRef`, `secretKeyRef` or `fileKeyRef`');
      else if (v.value) e.invalid([...at, 'env', i, 'valueFrom'], '', 'may not be specified when `value` is not empty');
      else if (sources.length > 1) e.invalid([...at, 'env', i, 'valueFrom'], '', 'may not have more than one field specified at a time');
    });
    const mounts = new Set();
    (c.volumeMounts ?? []).forEach((m, i) => {
      if (m?.name && !volumes.has(m.name)) e.notFound([...at, 'volumeMounts', i, 'name'], m.name);
      if (m?.mountPath && mounts.has(m.mountPath)) e.invalid([...at, 'volumeMounts', i, 'mountPath'], m.mountPath, 'must be unique');
      mounts.add(m?.mountPath);
    });
    validateResources(e, [...at, 'resources'], c.resources);
    const sidecar = init && c.restartPolicy === 'Always';
    for (const k of ['livenessProbe', 'readinessProbe', 'startupProbe', 'lifecycle'])
      if (init && !sidecar && c[k]) e.forbidden([...at, k], 'may not be set for init containers without restartPolicy=Always');
      else if (k !== 'lifecycle') validateProbe(e, [...at, k], c[k], k);
    if (c.lifecycle?.preStop && !['exec', 'httpGet', 'tcpSocket', 'sleep'].some((h) => c.lifecycle.preStop[h]))
      e.required([...at, 'lifecycle', 'preStop'], 'must specify a handler type');
    if (c.lifecycle?.preStop?.sleep) {
      const grace = spec.terminationGracePeriodSeconds ?? 30;
      const s = c.lifecycle.preStop.sleep.seconds;
      if (typeof s === 'number' && (s < 0 || s > grace))
        e.invalid([...at, 'lifecycle', 'preStop', 'sleep'], s, `must be non-negative and less than terminationGracePeriodSeconds (${grace})`);
    }
  };
  (spec.initContainers ?? []).forEach((c, i) => container(c, [...path, 'initContainers', i], true));
  (Array.isArray(spec.containers) ? spec.containers : []).forEach((c, i) => container(c, [...path, 'containers', i], false));
  if (restart && !restart.includes(spec.restartPolicy ?? 'Always')) {
    if (ownerKind === 'Job') e.required([...path, 'restartPolicy'], 'valid values: "OnFailure", "Never"');
    else e.unsupported([...path, 'restartPolicy'], spec.restartPolicy, restart);
  }
  nonNegative(e, [...path, 'terminationGracePeriodSeconds'], spec.terminationGracePeriodSeconds);
  (spec.tolerations ?? []).forEach((t, i) => {
    const at = [...path, 'tolerations', i];
    if (t?.operator && !['Exists', 'Equal', 'Lt', 'Gt'].includes(t.operator)) e.unsupported([...at, 'operator'], t.operator, ['Equal', 'Exists']);
    if (t?.operator === 'Exists' && t.value) e.invalid([...at, 'operator'], t.value, "value must be empty when `operator` is 'Exists'");
    if (t && !t.key && t.operator !== 'Exists') e.invalid([...at, 'operator'], t.operator ?? '', 'operator must be Exists when `key` is empty, which means "match all values and all keys"');
    if (t?.effect && !['NoSchedule', 'PreferNoSchedule', 'NoExecute'].includes(t.effect)) e.unsupported([...at, 'effect'], t.effect, ['NoSchedule', 'PreferNoSchedule', 'NoExecute']);
  });
  (spec.topologySpreadConstraints ?? []).forEach((t, i) => {
    const at = [...path, 'topologySpreadConstraints', i];
    if (t?.maxSkew !== undefined && t.maxSkew < 1) e.invalid([...at, 'maxSkew'], t.maxSkew, 'must be greater than zero');
    if (t?.whenUnsatisfiable && !['DoNotSchedule', 'ScheduleAnyway'].includes(t.whenUnsatisfiable)) e.unsupported([...at, 'whenUnsatisfiable'], t.whenUnsatisfiable, ['DoNotSchedule', 'ScheduleAnyway']);
  });
}

function validateWorkload(e, o, { emptyFor }) {
  const { spec } = o;
  nonNegative(e, ['spec', 'replicas'], spec.replicas);
  validateSelector(e, ['spec', 'selector'], spec.selector);
  const labels = spec.template?.metadata?.labels ?? {};
  validateLabels(e, ['spec', 'template', 'metadata', 'labels'], labels);
  if (spec.selector) {
    const count = Object.keys(spec.selector.matchLabels ?? {}).length + (spec.selector.matchExpressions ?? []).length;
    if (!count) e.invalid(['spec', 'selector'], spec.selector, `empty selector is invalid for ${emptyFor}`);
    else if (spec.template && !selects(spec.selector, labels))
      e.invalid(['spec', 'template', 'metadata', 'labels'], spec.template.metadata?.labels ?? null, '`selector` does not match template `labels`');
  }
  if (spec.template)
    validatePodSpec(e, ['spec', 'template', 'spec'],
      { ...spec.template.spec, volumeClaims: (spec.volumeClaimTemplates ?? []).map((c) => c?.metadata?.name) },
      { restart: ['Always'] });
}

const intOrPercentRule = (e, path, v) => {
  if (typeof v === 'string' && !/^\d+%$/.test(v)) e.invalid(path, v, "a valid percent string must be a numeric string followed by an ending '%' (e.g. '1%',  or '93%', regex used for validation is '[0-9]+%')");
  nonNegative(e, path, v);
};
const isZero = (v) => v === 0 || v === '0%';

const jobRules = (e, path, spec) => {
  for (const k of ['parallelism', 'completions', 'backoffLimit', 'activeDeadlineSeconds', 'ttlSecondsAfterFinished']) nonNegative(e, [...path, k], spec?.[k]);
  if (spec?.template) validatePodSpec(e, [...path, 'template', 'spec'], spec.template.spec, { restart: ['OnFailure', 'Never'], ownerKind: 'Job' });
};

const RULES = {
  Pod: (e, o) => validatePodSpec(e, ['spec'], o.spec, { restart: ['Always', 'OnFailure', 'Never'] }),
  Deployment(e, o) {
    validateWorkload(e, o, { emptyFor: 'deployment' });
    const s = o.spec.strategy ?? {};
    if (s.type && !['Recreate', 'RollingUpdate'].includes(s.type)) e.unsupported(['spec', 'strategy', 'type'], s.type, ['Recreate', 'RollingUpdate']);
    if (s.type === 'Recreate' && s.rollingUpdate) e.forbidden(['spec', 'strategy', 'rollingUpdate'], "may not be specified when strategy `type` is 'Recreate'");
    if (s.rollingUpdate) {
      const { maxSurge = '25%', maxUnavailable = '25%' } = s.rollingUpdate;
      intOrPercentRule(e, ['spec', 'strategy', 'rollingUpdate', 'maxSurge'], maxSurge);
      intOrPercentRule(e, ['spec', 'strategy', 'rollingUpdate', 'maxUnavailable'], maxUnavailable);
      if (isZero(maxSurge) && isZero(maxUnavailable)) e.invalid(['spec', 'strategy', 'rollingUpdate', 'maxUnavailable'], maxUnavailable, 'may not be 0 when `maxSurge` is 0');
    }
    nonNegative(e, ['spec', 'minReadySeconds'], o.spec.minReadySeconds);
    if (o.spec.progressDeadlineSeconds !== undefined && o.spec.progressDeadlineSeconds <= (o.spec.minReadySeconds ?? 0))
      e.invalid(['spec', 'progressDeadlineSeconds'], o.spec.progressDeadlineSeconds, 'must be greater than minReadySeconds');
  },
  ReplicaSet: (e, o) => validateWorkload(e, o, { emptyFor: 'replicaset' }),
  StatefulSet(e, o) {
    validateWorkload(e, o, { emptyFor: 'statefulset' });
    (o.spec.volumeClaimTemplates ?? []).forEach((c, i) => claimRules(e, ['spec', 'volumeClaimTemplates', i, 'spec'], c?.spec));
  },
  Job(e, o) {
    jobRules(e, ['spec'], o.spec);
  },
  CronJob(e, o) {
    const { spec } = o;
    if (spec.schedule !== undefined) {
      if (/TZ/.test(spec.schedule)) e.invalid(['spec', 'schedule'], spec.schedule, 'cannot use TZ or CRON_TZ in schedule, use timeZone field instead');
      else {
        const p = parseSchedule(spec.schedule);
        if (p.error) e.invalid(['spec', 'schedule'], spec.schedule, p.error);
      }
    }
    if (spec.timeZone !== undefined) {
      let ok = Boolean(spec.timeZone) && !/^local$/i.test(spec.timeZone);
      try {
        if (ok) new Intl.DateTimeFormat('en', { timeZone: spec.timeZone });
      } catch {
        ok = false;
      }
      if (!ok) e.invalid(['spec', 'timeZone'], spec.timeZone, `unknown time zone ${spec.timeZone}`);
    }
    if (spec.concurrencyPolicy && !['Allow', 'Forbid', 'Replace'].includes(spec.concurrencyPolicy)) e.unsupported(['spec', 'concurrencyPolicy'], spec.concurrencyPolicy, ['Allow', 'Forbid', 'Replace']);
    jobRules(e, ['spec', 'jobTemplate', 'spec'], spec.jobTemplate?.spec);
  },
  Service(e, o) {
    const spec = o.spec ?? {};
    const type = spec.type ?? 'ClusterIP';
    if (!/^[a-z]([-a-z0-9]*[a-z0-9])?$/.test(o.metadata.name) || o.metadata.name.length > 63) e.invalid(['metadata', 'name'], o.metadata.name, DNS1035_MSG);
    if (!['ClusterIP', 'NodePort', 'LoadBalancer', 'ExternalName'].includes(type)) e.unsupported(['spec', 'type'], type, ['ClusterIP', 'ExternalName', 'LoadBalancer', 'NodePort']);
    if (type === 'ExternalName') {
      if (!spec.externalName) e.required(['spec', 'externalName'], '');
      return;
    }
    if (!spec.ports?.length && spec.clusterIP !== 'None') e.required(['spec', 'ports'], '');
    (spec.ports ?? []).forEach((p, i) => {
      const at = ['spec', 'ports', i];
      if (spec.ports.length > 1 && !p?.name) e.required([...at, 'name'], '');
      port(e, [...at, 'port'], p?.port);
      port(e, [...at, 'targetPort'], p?.targetPort);
      if (p?.nodePort !== undefined) {
        if (type === 'ClusterIP') e.forbidden([...at, 'nodePort'], "may not be used when `type` is 'ClusterIP'");
        else if (p.nodePort < 30000 || p.nodePort > 32767) e.invalid([...at, 'nodePort'], p.nodePort, 'provided port is not in the valid range. The range of valid ports is 30000-32767');
      }
    });
    validateLabels(e, ['spec', 'selector'], spec.selector);
  },
  ConfigMap(e, o) {
    for (const k of Object.keys(o.data ?? {}))
      if (!/^[-._a-zA-Z0-9]+$/.test(k)) e.invalid(['data', k], k, "a valid config key must consist of alphanumeric characters, '-', '_' or '.' (e.g. 'key.name',  or 'KEY_NAME',  or 'key-name', regex used for validation is '[-._a-zA-Z0-9]+')");
  },
  Secret(e, o) {
    for (const k of Object.keys({ ...o.data, ...o.stringData }))
      if (!/^[-._a-zA-Z0-9]+$/.test(k)) e.invalid(['data', k], k, "a valid config key must consist of alphanumeric characters, '-', '_' or '.' (e.g. 'key.name',  or 'KEY_NAME',  or 'key-name', regex used for validation is '[-._a-zA-Z0-9]+')");
    if (o.type === 'kubernetes.io/tls')
      for (const k of ['tls.crt', 'tls.key']) if (o.data?.[k] === undefined && o.stringData?.[k] === undefined) e.required(['data', k], '');
  },
  Ingress(e, o) {
    const spec = o.spec ?? {};
    if (!spec.rules?.length && !spec.defaultBackend) e.invalid(['spec'], [], 'either `defaultBackend` or `rules` must be specified');
    const backend = (at, b) => {
      if (!b) return;
      if (!b.service && !b.resource) return e.required(at, 'resource or service backend is required');
      if (b.service) {
        if (!b.service.name) e.required([...at, 'service', 'name'], '');
        if (!b.service.port || (b.service.port.name === undefined && b.service.port.number === undefined)) e.required([...at, 'service', 'port'], 'port name or number is required');
        else if (b.service.port.name !== undefined && b.service.port.number !== undefined) e.invalid([...at, 'service', 'port'], '', 'cannot set both port name & port number');
      }
    };
    backend(['spec', 'defaultBackend'], spec.defaultBackend);
    (spec.rules ?? []).forEach((r, i) => {
      if (r?.host && !SUBDOMAIN.test(r.host.replace(/^\*\./, ''))) e.invalid(['spec', 'rules', i, 'host'], r.host, SUBDOMAIN_MSG);
      if (r?.http && !r.http.paths?.length) e.required(['spec', 'rules', i, 'http', 'paths'], '');
      (r?.http?.paths ?? []).forEach((p, j) => {
        const at = ['spec', 'rules', i, 'http', 'paths', j];
        if (p?.pathType && !['Exact', 'Prefix', 'ImplementationSpecific'].includes(p.pathType)) e.unsupported([...at, 'pathType'], p.pathType, ['Exact', 'ImplementationSpecific', 'Prefix']);
        if (p?.pathType && p.pathType !== 'ImplementationSpecific' && !String(p.path ?? '').startsWith('/')) e.invalid([...at, 'path'], p.path ?? '', 'must be an absolute path');
        backend([...at, 'backend'], p?.backend);
      });
    });
  },
  HorizontalPodAutoscaler(e, o) {
    const { spec } = o;
    if (spec.minReplicas < 0) e.invalid(['spec', 'minReplicas'], spec.minReplicas, 'must be greater than or equal to 0');
    // From 1.37 an HPA may scale to zero, but not on CPU or memory: no pods, no metric.
    if (spec.minReplicas === 0 && !(spec.metrics ?? []).some((m) => ['Object', 'External'].includes(m?.type)))
      e.forbidden(['spec', 'metrics'], 'must specify at least one Object or External metric to support scaling to zero replicas');
    if (spec.maxReplicas === 0) e.required(['spec', 'maxReplicas'], 'must be set and greater than 0');
    else if (spec.maxReplicas < 0) e.invalid(['spec', 'maxReplicas'], spec.maxReplicas, 'must be greater than or equal to 1');
    else if (spec.maxReplicas < (spec.minReplicas ?? 1)) e.invalid(['spec', 'maxReplicas'], spec.maxReplicas, 'must be greater than or equal to `minReplicas`');
    const known = { Resource: 'resource', ContainerResource: 'containerResource', Pods: 'pods', Object: 'object', External: 'external' };
    (spec.metrics ?? []).forEach((m, i) => {
      const at = ['spec', 'metrics', i];
      if (!known[m?.type]) return e.unsupported([...at, 'type'], m?.type, Object.keys(known).sort());
      const source = m[known[m.type]];
      if (!source) return e.required([...at, known[m.type]], `must populate information for the given metric source`);
      const t = source.target ?? {};
      if (!['Utilization', 'Value', 'AverageValue'].includes(t.type)) e.unsupported([...at, known[m.type], 'target', 'type'], t.type ?? '', ['Utilization', 'Value', 'AverageValue']);
      if (m.type === 'Resource' && t.averageUtilization === undefined && t.averageValue === undefined) e.required([...at, 'resource', 'target', 'averageUtilization'], 'must set either a target raw value or a target utilization');
      if (t.averageUtilization !== undefined && t.averageUtilization < 1) e.invalid([...at, known[m.type], 'target', 'averageUtilization'], t.averageUtilization, 'must be greater than 0');
    });
  },
  PodDisruptionBudget(e, o) {
    const s = o.spec ?? {};
    if (s.minAvailable !== undefined && s.maxUnavailable !== undefined) e.invalid(['spec'], { minAvailable: s.minAvailable, maxUnavailable: s.maxUnavailable }, 'minAvailable and maxUnavailable cannot be both set');
    for (const k of ['minAvailable', 'maxUnavailable']) if (s[k] !== undefined) intOrPercentRule(e, ['spec', k], s[k]);
    validateSelector(e, ['spec', 'selector'], s.selector);
  },
  PersistentVolumeClaim: (e, o) => claimRules(e, ['spec'], o.spec),
  Role: (e, o) => roleRules(e, o),
  ClusterRole: (e, o) => roleRules(e, o),
  RoleBinding: (e, o) => bindingRules(e, o, ['Role', 'ClusterRole']),
  ClusterRoleBinding: (e, o) => bindingRules(e, o, ['ClusterRole']),
};

function claimRules(e, path, spec) {
  if (!spec?.accessModes?.length) e.required([...path, 'accessModes'], 'at least 1 access mode is required');
  (spec?.accessModes ?? []).forEach((m, i) => {
    const ok = ['ReadOnlyMany', 'ReadWriteMany', 'ReadWriteOnce', 'ReadWriteOncePod'];
    if (!ok.includes(m)) e.unsupported([...path, 'accessModes', i], m, ok);
  });
  if (spec?.resources?.requests?.storage === undefined) e.required([...path, 'resources', 'requests', 'storage'], '');
}
function roleRules(e, o) {
  (o.rules ?? []).forEach((r, i) => {
    const at = ['rules', i];
    if (!r?.verbs?.length) e.required([...at, 'verbs'], 'verbs must contain at least one value');
    if (r?.nonResourceURLs?.length) return;
    if (!r?.apiGroups?.length) e.required([...at, 'apiGroups'], 'resource rules must supply at least one api group', 'the core group (pods, services, secrets) is the empty string ""');
    if (!r?.resources?.length) e.required([...at, 'resources'], 'resource rules must supply at least one resource');
  });
}
function bindingRules(e, o, kinds) {
  if (o.roleRef) {
    if (o.roleRef.apiGroup !== undefined && o.roleRef.apiGroup !== 'rbac.authorization.k8s.io') e.unsupported(['roleRef', 'apiGroup'], o.roleRef.apiGroup, ['rbac.authorization.k8s.io']);
    if (o.roleRef.kind && !kinds.includes(o.roleRef.kind)) e.unsupported(['roleRef', 'kind'], o.roleRef.kind, kinds);
  }
  (o.subjects ?? []).forEach((s, i) => {
    if (!['ServiceAccount', 'User', 'Group'].includes(s?.kind)) return e.unsupported(['subjects', i, 'kind'], s?.kind, ['Group', 'ServiceAccount', 'User']);
    if (s.kind === 'ServiceAccount' && !s.namespace) e.required(['subjects', i, 'namespace'], '');
    if (s.kind === 'ServiceAccount' && s.apiGroup) e.unsupported(['subjects', i, 'apiGroup'], s.apiGroup, ['']);
  });
}

// ---- Defaults --------------------------------------------------------------

const probeDefaults = (p) =>
  p && { ...p, initialDelaySeconds: p.initialDelaySeconds ?? 0, timeoutSeconds: p.timeoutSeconds ?? 1, periodSeconds: p.periodSeconds || 10, successThreshold: p.successThreshold || 1, failureThreshold: p.failureThreshold || 3 };

function containerDefaults(c) {
  const tag = /[:@][^/]*$/.exec(c.image ?? '')?.[0] ?? '';
  const latest = !tag || tag === ':latest';
  const limits = c.resources?.limits ?? {};
  const requests = { ...limits, ...c.resources?.requests };
  const out = { ...c, imagePullPolicy: c.imagePullPolicy ?? (latest ? 'Always' : 'IfNotPresent'), resources: { limits, requests } };
  for (const k of ['livenessProbe', 'readinessProbe', 'startupProbe']) if (c[k]) out[k] = probeDefaults(c[k]);
  if (c.ports) out.ports = c.ports.map((p) => ({ protocol: 'TCP', ...p }));
  return out;
}
export const podSpecDefaults = (spec, restartPolicy = 'Always') => ({
  ...spec,
  restartPolicy: spec.restartPolicy ?? restartPolicy,
  terminationGracePeriodSeconds: spec.terminationGracePeriodSeconds ?? 30,
  serviceAccountName: spec.serviceAccountName ?? 'default',
  containers: (spec.containers ?? []).map(containerDefaults),
  ...(spec.initContainers ? { initContainers: spec.initContainers.map(containerDefaults) } : {}),
});
const templateDefaults = (t) => ({ ...t, metadata: { ...t.metadata }, spec: podSpecDefaults(t.spec) });
const jobSpecDefaults = (s) => ({
  ...s,
  parallelism: s.parallelism ?? 1,
  completions: s.completions ?? (s.parallelism ? undefined : 1),
  backoffLimit: s.backoffLimit ?? 6,
  template: templateDefaults(s.template),
});

const DEFAULTS = {
  Pod: (o) => ({ ...o, spec: podSpecDefaults(o.spec) }),
  Deployment(o) {
    const s = o.spec;
    const type = s.strategy?.type ?? 'RollingUpdate';
    return {
      ...o,
      spec: {
        ...s,
        replicas: s.replicas ?? 1,
        minReadySeconds: s.minReadySeconds ?? 0,
        progressDeadlineSeconds: s.progressDeadlineSeconds ?? 600,
        revisionHistoryLimit: s.revisionHistoryLimit ?? 10,
        strategy: type === 'Recreate' ? { type } : { type, rollingUpdate: { maxSurge: '25%', maxUnavailable: '25%', ...s.strategy?.rollingUpdate } },
        template: templateDefaults(s.template),
      },
    };
  },
  ReplicaSet: (o) => ({ ...o, spec: { ...o.spec, replicas: o.spec.replicas ?? 1, template: templateDefaults(o.spec.template) } }),
  StatefulSet: (o) => ({ ...o, spec: { ...o.spec, replicas: o.spec.replicas ?? 1, podManagementPolicy: o.spec.podManagementPolicy ?? 'OrderedReady', updateStrategy: { type: 'RollingUpdate', ...o.spec.updateStrategy }, template: templateDefaults(o.spec.template) } }),
  Job: (o) => ({ ...o, spec: jobSpecDefaults(o.spec) }),
  CronJob: (o) => ({ ...o, spec: { ...o.spec, concurrencyPolicy: o.spec.concurrencyPolicy ?? 'Allow', suspend: o.spec.suspend ?? false, successfulJobsHistoryLimit: o.spec.successfulJobsHistoryLimit ?? 3, failedJobsHistoryLimit: o.spec.failedJobsHistoryLimit ?? 1, jobTemplate: { ...o.spec.jobTemplate, spec: jobSpecDefaults(o.spec.jobTemplate.spec) } } }),
  Service: (o) => ({ ...o, spec: { ...o.spec, type: o.spec.type ?? 'ClusterIP', ports: (o.spec.ports ?? []).map((p) => ({ protocol: 'TCP', ...p, targetPort: p.targetPort ?? p.port })) } }),
  Secret: (o) => ({ ...o, type: o.type ?? 'Opaque', data: { ...o.data, ...Object.fromEntries(Object.entries(o.stringData ?? {}).map(([k, v]) => [k, Buffer.from(v).toString('base64')])) }, stringData: undefined }),
  HorizontalPodAutoscaler: (o) => ({ ...o, spec: { ...o.spec, minReplicas: o.spec.minReplicas ?? 1, metrics: o.spec.metrics?.length ? o.spec.metrics : [{ type: 'Resource', resource: { name: 'cpu', target: { type: 'Utilization', averageUtilization: 80 } } }] } }),
};

// ---- Reading a manifest ----------------------------------------------------

const article = (kind) => (/^[AEIOU]/.test(kind) ? 'an' : 'a');

/**
 * One document as the API server takes it: `{ object }` or `{ errors: [{ message, line, hint }] }`.
 * `file` is the name kubectl would show. `namespace` is the current one (-n).
 */
export function admit(doc, { root, file = 'app.yaml', namespace = 'default' }) {
  const { data } = doc;
  const fail = (message, path = [], hint) => ({ errors: [{ message, line: doc.line(path), ...(hint ? { hint } : {}) }] });
  if (!isMap(data)) return fail(`error: error parsing ${file}: the document is not a map of keys`);
  const { apiVersion, kind } = data;
  if (!apiVersion) return fail(`error: error validating "${file}": error validating data: apiVersion not set`, [], 'every object starts with apiVersion, kind, metadata');
  if (!kind) return fail(`error: error validating "${file}": error validating data: kind not set`, [], 'every object starts with apiVersion, kind, metadata');
  const schemas = loadSchemas(root);
  const type = schemas.kinds[`${apiVersion}/${kind}`];
  const name = data.metadata?.name;
  if (!type) {
    const real = schemas.known[kind];
    const right = KINDS.find((k) => k.kind === kind);
    if (real?.includes(String(apiVersion)) && !right)
      return fail(`This lab's cluster has no ${kind}: it runs ${KINDS.map((k) => k.kind).join(', ')}.`, ['kind']);
    const guess = !real && closest(String(kind), Object.keys(schemas.known));
    const hint = right ? `${kind} is in ${right.apiVersion}` : real ? `${kind} is in ${real.join(', ')}` : guess ? `did you mean "${guess}"?` : undefined;
    return fail(
      `error: resource mapping not found for name: "${name ?? ''}" namespace: "${data.metadata?.namespace ?? ''}" from "${file}": no matches for kind "${kind}" in version "${apiVersion}" ensure CRDs are installed first`,
      real ? ['apiVersion'] : ['kind'], hint);
  }
  const version = String(apiVersion).split('/').pop();
  const { unknown, types } = checkShape(schemas, type, data);
  const at = (p) => ({ line: doc.line(p.path), ...(p.hint ? { hint: p.hint } : {}) });
  const wrap = (text) => `Error from server (BadRequest): error when creating "${file}": ${kind} in version "${version}" cannot be handled as a ${kind}: ${text}`;
  if (types.length) return { errors: types.map((p) => ({ message: wrap(p.message), ...at(p) })) };
  if (unknown.length) return { errors: unknown.map((p) => ({ message: wrap(`strict decoding error: ${p.message}`), ...at(p) })) };

  const info = kindInfo(kind);
  const e = collector();
  if (!name) e.required(['metadata', 'name'], 'name or generateName is required');
  else if (kind !== 'Service' && !(groupOf(apiVersion) === 'rbac.authorization.k8s.io') && !SUBDOMAIN.test(name)) e.invalid(['metadata', 'name'], name, SUBDOMAIN_MSG);
  validateLabels(e, ['metadata', 'labels'], data.metadata?.labels);
  const needsSpec = schemas.definitions[type].properties.spec && kind !== 'Namespace';
  requiredBySchema(schemas, type, data, e);
  if (needsSpec && !isMap(data.spec)) e.required(['spec'], '');
  else if (name && RULES[kind]) RULES[kind](e, data);
  if (kind === 'Secret')
    for (const [k, v] of Object.entries(data.data ?? {}))
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(String(v).replace(/\s/g, ''))) {
        const bad = /[^A-Za-z0-9+/=\s]/.exec(v)?.index ?? String(v).replace(/=+$/, '').length;
        return fail(wrap(`illegal base64 data at input byte ${bad}`), ['data', k], '`data` holds base64; write plain text under `stringData` instead');
      }
  // The schema and the rules may both notice the same missing field.
  const seen = new Set();
  const list = e.errors.filter((x) => {
    const key = pathText(x.path);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (list.length) {
    const head = `The ${kind} "${name ?? ''}" is invalid:`;
    return { errors: list.map((x) => ({ message: `${head} ${x.message}`, line: doc.line(x.path), ...(x.hint ? { hint: x.hint } : {}) })) };
  }
  const object = structuredClone(data);
  object.metadata = { ...object.metadata, ...(info.namespaced ? { namespace: object.metadata.namespace ?? namespace } : {}) };
  return { object: DEFAULTS[kind] ? DEFAULTS[kind](object) : object, article: article(kind) };
}

/** The kind's full name in kubectl's output: "deployment.apps/api". */
export const nameOf = (o) => `${kindInfo(o.kind).short}/${o.metadata.name}`;

/** What a pod asks for, as the scheduler counts it: `{ cpu, memory }` (init containers run one at a time). */
export function podRequests(spec) {
  const sum = (list, pick) => list.reduce((n, c) => n + pick(c.resources?.requests ?? {}), 0);
  const all = (pick) => {
    const sidecars = (spec.initContainers ?? []).filter((c) => c.restartPolicy === 'Always');
    const inits = (spec.initContainers ?? []).filter((c) => c.restartPolicy !== 'Always').map((c) => pick(c.resources?.requests ?? {}));
    return Math.max(sum([...spec.containers, ...sidecars], pick), ...inits, 0);
  };
  return { cpu: all((r) => cpuOf(r.cpu)), memory: all((r) => memoryOf(r.memory)) };
}
export const showRequests = (spec) => {
  const r = podRequests(spec);
  return { cpu: formatCpu(r.cpu), memory: formatMemory(r.memory) };
};

/** The pod's quality of service class, as the kubelet computes it. */
export function qosClass(spec) {
  const all = [...spec.containers, ...(spec.initContainers ?? [])];
  const any = all.some((c) => ['cpu', 'memory'].some((k) => c.resources?.requests?.[k] !== undefined || c.resources?.limits?.[k] !== undefined));
  if (!any) return 'BestEffort';
  const full = all.every((c) =>
    ['cpu', 'memory'].every((k) => {
      const l = c.resources?.limits?.[k];
      const r = c.resources?.requests?.[k] ?? l;
      return l !== undefined && parseQuantity(l) === parseQuantity(r);
    }));
  return full ? 'Guaranteed' : 'Burstable';
}
