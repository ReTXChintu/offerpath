// A small `kubectl kustomize`: bases and overlays, namespace, name prefix and
// suffix, labels, images, replicas, strategic merge patches (with the real merge
// keys of the Kubernetes schemas), JSON 6902 patches, and ConfigMap and Secret
// generators with a content hash in the name. The hash is not Kustomize's own,
// but it changes when the content does, which is what matters.
import { closest, loadSchemas } from './schema.mjs';
import { readYaml, toYaml } from './yaml.mjs';

const FIELDS = ['apiVersion', 'kind', 'metadata', 'resources', 'namespace', 'namePrefix', 'nameSuffix', 'labels', 'commonLabels', 'commonAnnotations', 'images', 'replicas', 'patches', 'patchesStrategicMerge', 'configMapGenerator', 'secretGenerator', 'generatorOptions'];

const join = (dir, path) => {
  const out = [];
  for (const p of `${dir}/${path}`.split('/')) if (p === '..') out.pop(); else if (p && p !== '.') out.push(p);
  return out.join('/');
};
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
class Problem extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}

/** Strategic merge: maps merge, lists merge by their merge key (containers by name), null deletes. */
export function strategicMerge(schemas, type, base, patch) {
  const resolve = (s) => (s?.$ref ? schemas.definitions[s.$ref] : s);
  const merge = (schema, a, b) => {
    if (!isMap(b)) return b;
    if (b.$patch === 'replace') {
      const rest = { ...b };
      delete rest.$patch;
      return rest;
    }
    const out = isMap(a) ? { ...a } : {};
    for (const [k, v] of Object.entries(b)) {
      if (k === '$patch') continue;
      const field = schema?.properties?.[k] ?? schema?.additionalProperties;
      if (v === null) delete out[k];
      else if (Array.isArray(v)) {
        const key = field?.['x-kubernetes-patch-merge-key'];
        const strategy = field?.['x-kubernetes-patch-strategy'] ?? '';
        const item = resolve(field?.items);
        if (key && strategy.includes('merge') && v.every(isMap)) {
          let list = [...(out[k] ?? [])];
          const added = [];
          for (const x of v) {
            const i = list.findIndex((y) => y?.[key] === x[key]);
            if (x.$patch === 'delete') list = list.filter((y) => y?.[key] !== x[key]);
            else if (i >= 0) list[i] = merge(item, list[i], x);
            else added.push(x);
          }
          out[k] = [...added, ...list];
        } else if (strategy.includes('merge')) out[k] = [...new Set([...(out[k] ?? []), ...v])];
        else out[k] = v;
      } else out[k] = merge(resolve(field), out[k], v);
    }
    return out;
  };
  return merge(schemas.definitions[type], base, patch);
}

function json6902(object, ops) {
  const out = structuredClone(object);
  for (const { op, path, value } of ops) {
    const keys = path.split('/').slice(1).map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
    const last = keys.pop();
    let at = out;
    for (const k of keys) {
      if (at?.[k] === undefined) throw new Problem(`${op} operation does not apply: doc is missing path: "${path}": missing value`);
      at = at[k];
    }
    if (op !== 'add' && at?.[last] === undefined) throw new Problem(`${op} operation does not apply: doc is missing key: ${path}: missing value`);
    if (op === 'remove') {
      if (Array.isArray(at)) at.splice(Number(last), 1);
      else delete at[last];
    }
    else if (op === 'add' && Array.isArray(at)) at.splice(last === '-' ? at.length : Number(last), 0, value);
    else at[last] = value;
  }
  return out;
}

const hashOf = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  const abc = 'bcdfghkmt2456789';
  let s = '';
  for (let i = 0; i < 10; i++) {
    s += abc[h % 16];
    h = (Math.imul(h, 0x5bd1e995) ^ (h >>> 11)) >>> 0;
  }
  return s;
};

const templateOf = (o) => (o.kind === 'CronJob' ? o.spec?.jobTemplate?.spec?.template : o.spec?.template);
const podSpecOf = (o) => (o.kind === 'Pod' ? o.spec : templateOf(o)?.spec);
const containersOf = (o) => [...(podSpecOf(o)?.initContainers ?? []), ...(podSpecOf(o)?.containers ?? [])];

/** Points every reference to a renamed object at its new name. */
function rename(objects, map) {
  const to = (kind, holder, key) => {
    const n = holder && map.get(`${kind}/${holder[key]}`);
    if (n) holder[key] = n;
  };
  for (const o of objects) {
    const pod = podSpecOf(o);
    for (const c of containersOf(o)) {
      for (const e of c.envFrom ?? []) {
        to('ConfigMap', e.configMapRef, 'name');
        to('Secret', e.secretRef, 'name');
      }
      for (const e of c.env ?? []) {
        to('ConfigMap', e.valueFrom?.configMapKeyRef, 'name');
        to('Secret', e.valueFrom?.secretKeyRef, 'name');
      }
    }
    for (const v of pod?.volumes ?? []) {
      to('ConfigMap', v.configMap, 'name');
      to('Secret', v.secret, 'secretName');
      to('PersistentVolumeClaim', v.persistentVolumeClaim, 'claimName');
    }
    for (const s of pod?.imagePullSecrets ?? []) to('Secret', s, 'name');
    to('ServiceAccount', pod, 'serviceAccountName');
    if (o.kind === 'StatefulSet') to('Service', o.spec, 'serviceName');
    if (o.kind === 'Ingress') {
      to('Service', o.spec?.defaultBackend?.service, 'name');
      for (const r of o.spec?.rules ?? []) for (const p of r.http?.paths ?? []) to('Service', p.backend?.service, 'name');
      for (const t of o.spec?.tls ?? []) to('Secret', t, 'secretName');
    }
    if (o.kind === 'HorizontalPodAutoscaler') to(o.spec?.scaleTargetRef?.kind, o.spec?.scaleTargetRef, 'name');
    if (o.roleRef) to(o.roleRef.kind, o.roleRef, 'name');
    for (const s of o.subjects ?? []) if (s.kind === 'ServiceAccount') to('ServiceAccount', s, 'name');
  }
}

function build(files, dir, ctx) {
  const name = ['kustomization.yaml', 'kustomization.yml', 'Kustomization'].map((f) => join(dir, f)).find((f) => files[f]);
  if (!name) throw new Problem(`unable to find one of 'kustomization.yaml', 'kustomization.yml' or 'Kustomization' in directory '${dir}'`);
  const { docs, error } = readYaml(files[name].text, { offset: files[name].offset });
  if (error) throw new Problem(`invalid Kustomization in ${name}: ${error.message}`, error.line);
  const doc = docs[0];
  const k = doc?.data;
  if (!isMap(k)) throw new Problem(`kustomization.yaml is empty: ${name}`, files[name].offset + 1);
  for (const key of Object.keys(k))
    if (!FIELDS.includes(key)) {
      const guess = closest(key, FIELDS);
      throw new Problem(`invalid Kustomization: json: unknown field "${key}"${guess ? ` (did you mean "${guess}"?)` : ''}`, doc.line([key]));
    }
  const need = (path, keys) => {
    const f = join(dir, path);
    if (!files[f]) throw new Problem(`accumulating resources: accumulation err='accumulating resources from '${path}': open ${f}: no such file or directory'`, doc.line(keys));
    return f;
  };

  let objects = [];
  for (const [i, r] of (k.resources ?? []).entries()) {
    const target = join(dir, r);
    if (/\.ya?ml$/.test(r)) {
      const f = need(r, ['resources', i]);
      const parsed = readYaml(files[f].text, { offset: files[f].offset });
      if (parsed.error) throw new Problem(`accumulating resources from '${r}': ${parsed.error.message}`, parsed.error.line);
      objects.push(...parsed.docs.map((d) => structuredClone(d.data)));
    } else if (Object.keys(files).some((f) => f.startsWith(`${target}/`))) objects.push(...build(files, target, ctx));
    else need(r, ['resources', i]);
  }
  for (const o of objects) if (!o?.kind || !o?.metadata?.name) throw new Problem(`missing Resource metadata in ${dir}`, doc.line(['resources']));
  const seen = new Set();
  for (const o of objects) {
    const id = `${o.kind}/${o.metadata.namespace ?? ''}/${o.metadata.name}`;
    if (seen.has(id)) throw new Problem(`may not add resource with an already registered id: ${o.kind}.${o.metadata.name}`, doc.line(['resources']));
    seen.add(id);
  }

  // Generators.
  const options = k.generatorOptions ?? {};
  for (const [field, kind] of [['configMapGenerator', 'ConfigMap'], ['secretGenerator', 'Secret']])
    for (const [i, g] of (k[field] ?? []).entries()) {
      const data = {};
      const add = (line, where) => {
        const m = /^([^=]+)=([\s\S]*)$/.exec(line);
        if (!m) throw new Problem(`literal values must be in the form key=value: ${line}`, doc.line([field, i, where]));
        data[m[1]] = m[2].replace(/^(["'])([\s\S]*)\1$/, '$2');
      };
      for (const l of g.literals ?? []) add(String(l), 'literals');
      for (const e of [g.envs ?? []].flat()) for (const l of files[need(e, [field, i, 'envs'])].text.split('\n')) if (l.trim() && !l.trim().startsWith('#')) add(l.trim(), 'envs');
      for (const f of g.files ?? []) {
        const [key, path] = String(f).includes('=') ? String(f).split('=') : [String(f).split('/').pop(), f];
        data[key] = files[need(path, [field, i, 'files'])].text;
      }
      const values = kind === 'Secret' ? Object.fromEntries(Object.entries(data).map(([a, b]) => [a, Buffer.from(b).toString('base64')])) : data;
      const exists = objects.find((o) => o.kind === kind && o.metadata.name === g.name);
      if (exists && ['merge', 'replace'].includes(g.behavior)) {
        exists.data = g.behavior === 'merge' ? { ...exists.data, ...values } : values;
        continue;
      }
      if (exists || g.behavior === 'merge') throw new Problem(exists ? `id resid.ResId{Kind:"${kind}", Name:"${g.name}"} exists; behavior must be merge or replace` : `id resid.ResId{Kind:"${kind}", Name:"${g.name}"} does not exist; cannot merge or replace`, doc.line([field, i]));
      const o = { apiVersion: 'v1', kind, metadata: { name: g.name }, data: values, ...(kind === 'Secret' ? { type: g.type ?? 'Opaque' } : {}) };
      objects.push(o);
      if (!(g.options?.disableNameSuffixHash ?? options.disableNameSuffixHash)) ctx.hashed.add(o);
    }

  // Patches.
  const patches = [...(k.patches ?? []).map((p, i) => ({ ...p, at: ['patches', i] })), ...(k.patchesStrategicMerge ?? []).map((path, i) => ({ path, at: ['patchesStrategicMerge', i] }))];
  for (const p of patches) {
    const f = p.path ? need(p.path, p.at) : null;
    const text = f ? files[f].text : String(p.patch ?? '');
    const parsed = readYaml(text, { offset: f ? files[f].offset : 0 });
    if (parsed.error) throw new Problem(`unable to parse SM or JSON patch from [${text.split('\n')[0]}…]: ${parsed.error.message}`, f ? parsed.error.line : doc.line(p.at));
    for (const d of parsed.docs) {
      const body = d.data;
      const isJson = Array.isArray(body);
      if (isJson && !p.target) throw new Problem('must specify a target for JSON patch', doc.line(p.at));
      const want = p.target ?? { kind: body.kind, name: body.metadata?.name };
      if (!isJson && !p.target && !want.name) throw new Problem('the patch has no metadata.name, so there is no way to find its target', f ? d.line([]) : doc.line(p.at));
      const like = (pattern, value) => pattern === undefined || new RegExp(`^(?:${pattern})$`).test(value ?? '');
      const hits = objects.filter((o) => like(want.kind, o.kind) && like(want.name, o.metadata.name) && like(want.namespace, o.metadata.namespace));
      if (!hits.length && !p.target) throw new Problem(`no resource matches strategic merge patch "${want.kind}.v1.${want.name}.[noNs]": no matches for Id ${want.kind}.v1.${want.name}.[noNs]; failed to find unique target for patch`, f ? d.line(['metadata', 'name']) : doc.line(p.at));
      for (const o of hits) {
        const type = ctx.schemas.kinds[`${o.apiVersion}/${o.kind}`];
        let next;
        try {
          if (isJson) next = json6902(o, body);
          else next = strategicMerge(ctx.schemas, type, o, { ...body, metadata: { ...body.metadata, name: o.metadata.name } });
        } catch (e) {
          e.line ??= f ? d.line([]) : doc.line(p.at);
          throw e;
        }
        if (!isJson && body.$patch === 'delete') objects = objects.filter((x) => x !== o);
        else {
          for (const key of Object.keys(o)) delete o[key];
          Object.assign(o, next);
        }
      }
    }
  }

  // Transformers.
  if (k.namespace)
    for (const o of objects) {
      if (!['Namespace', 'ClusterRole', 'ClusterRoleBinding'].includes(o.kind)) o.metadata.namespace = k.namespace;
      for (const s of o.subjects ?? []) if (s.kind === 'ServiceAccount') s.namespace = k.namespace;
    }
  const { namePrefix = '', nameSuffix = '' } = k;
  if (namePrefix || nameSuffix) {
    const map = new Map();
    for (const o of objects) {
      if (o.kind === 'Namespace') continue;
      const next = `${namePrefix}${o.metadata.name}${nameSuffix}`;
      map.set(`${o.kind}/${o.metadata.name}`, next);
      o.metadata.name = next;
    }
    rename(objects, map);
  }
  const label = (pairs, { selectors, templates }) => {
    for (const o of objects) {
      o.metadata.labels = { ...o.metadata.labels, ...pairs };
      const t = templateOf(o);
      if (t && (selectors || templates)) t.metadata = { ...t.metadata, labels: { ...t.metadata?.labels, ...pairs } };
      if (!selectors) continue;
      if (o.kind === 'Service' && o.spec?.selector) o.spec.selector = { ...o.spec.selector, ...pairs };
      else if (o.spec?.selector?.matchLabels) o.spec.selector.matchLabels = { ...o.spec.selector.matchLabels, ...pairs };
    }
  };
  if (k.commonLabels) label(k.commonLabels, { selectors: true });
  for (const l of k.labels ?? []) label(l.pairs ?? {}, { selectors: l.includeSelectors, templates: l.includeTemplates });
  if (k.commonAnnotations) for (const o of objects) {
    o.metadata.annotations = { ...o.metadata.annotations, ...k.commonAnnotations };
    const t = templateOf(o);
    if (t) t.metadata = { ...t.metadata, annotations: { ...t.metadata?.annotations, ...k.commonAnnotations } };
  }
  for (const i of k.images ?? [])
    for (const o of objects) for (const c of containersOf(o)) {
      const m = /^(.*?)(?::([^:/@]+))?(?:@(.+))?$/.exec(c.image ?? '');
      if (m[1] !== i.name) continue;
      const repo = i.newName ?? m[1];
      c.image = i.digest ? `${repo}@${i.digest}` : i.newTag !== undefined ? `${repo}:${i.newTag}` : `${repo}${m[2] ? `:${m[2]}` : ''}`;
    }
  for (const [i, r] of (k.replicas ?? []).entries()) {
    const hits = objects.filter((o) => ['Deployment', 'StatefulSet', 'ReplicaSet'].includes(o.kind) && [r.name, `${namePrefix}${r.name}${nameSuffix}`].includes(o.metadata.name));
    if (!hits.length) throw new Problem(`resource with name ${r.name} does not match a config with the following GVK [Deployment.apps StatefulSet.apps ReplicaSet.apps ReplicationController]`, doc.line(['replicas', i]));
    for (const o of hits) o.spec.replicas = r.count;
  }
  return objects;
}

export function kustomize(files, dir, { root }) {
  const ctx = { schemas: loadSchemas(root), hashed: new Set() };
  try {
    const objects = build(files, dir.replace(/\/$/, ''), ctx);
    // The content hash comes last, once overlays have merged into the generated objects.
    const map = new Map();
    for (const o of objects)
      if (ctx.hashed.has(o)) {
        const next = `${o.metadata.name}-${hashOf(JSON.stringify([o.metadata.name, o.data]))}`;
        map.set(`${o.kind}/${o.metadata.name}`, next);
        o.metadata.name = next;
      }
    rename(objects, map);
    return { objects, text: objects.map(toYaml).join('---\n') };
  } catch (e) {
    if (e instanceof Problem) return { error: { message: `error: ${e.message}`, line: e.line ?? null } };
    throw e;
  }
}
