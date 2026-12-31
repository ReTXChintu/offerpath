// Checks an object against the real Kubernetes schema of its kind (the pack's
// pack-data/schemas/kubernetes.json), with the API server's own words:
//   strict decoding error: unknown field "spec.template.spec.containers[0].imag"
//   json: cannot unmarshal string into Go struct field DeploymentSpec.spec.replicas of type int32
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseQuantity } from './quantity.mjs';

const cache = new Map();
export function loadSchemas(root) {
  if (!cache.has(root))
    cache.set(root, JSON.parse(readFileSync(join(root, 'pack-data', 'schemas', 'kubernetes.json'), 'utf8')));
  return cache.get(root);
}

export const pathText = (path) =>
  path.reduce((s, p) => (typeof p === 'number' ? `${s}[${p}]` : /[./]/.test(p) ? `${s}[${p}]` : s ? `${s}.${p}` : p), '');

const goPath = (path) => path.filter((p) => typeof p !== 'number').join('.');
const typeOf = (v) =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'boolean' ? 'bool' : typeof v;
const short = (name) => name.split('.').pop();

/** Edit distance, two swapped letters counting once, for "did you mean". */
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
export function closest(word, words) {
  const w = String(word).toLowerCase();
  const best = words
    .map((k) => ({ k, d: distance(w, k.toLowerCase()) }))
    .sort((a, b) => a.d - b.d)[0];
  return best && best.d <= Math.max(1, Math.floor(word.length / 3)) ? best.k : null;
}

/**
 * Every problem of `data` as the type `name`: `{ unknown, types }`, each a list
 * of `{ path, message, hint }`. Unknown fields come first in the API server's
 * strict check; a wrong type stops the decoding at the first one.
 */
export function checkShape(schemas, name, data) {
  const unknown = [];
  const types = [];
  const wrong = (path, value, type, owner) => {
    const hint =
      type === 'string' && (typeof value === 'number' || typeof value === 'boolean')
        ? `YAML reads ${JSON.stringify(value)} as a ${typeof value === 'number' ? 'number' : 'boolean'}: put quotes around it`
        : type === 'array'
          ? 'this field is a list: its items start with a dash'
          : undefined;
    const goType = type === 'array' ? 'a list' : type;
    types.push({
      path,
      message: `json: cannot unmarshal ${typeOf(value)} into Go struct field ${owner}.${goPath(path)} of type ${goType}`,
      ...(hint ? { hint } : {}),
    });
  };
  const walk = (schema, value, path, owner) => {
    if (value === null || value === undefined) return;
    if (schema.$ref) {
      const def = schemas.definitions[schema.$ref];
      const type = short(schema.$ref);
      if (type === 'IntOrString') {
        if (!Number.isInteger(value) && typeof value !== 'string') wrong(path, value, 'intstr.IntOrString', owner);
        return;
      }
      if (type === 'Quantity') {
        if (!['string', 'number'].includes(typeof value)) wrong(path, value, 'resource.Quantity', owner);
        else if (parseQuantity(value) === null)
          types.push({
            path,
            message: `quantities must match the regular expression '^([+-]?[0-9.]+)([eEinumkKMGTP]*[-+]?[0-9]*)$'`,
            hint: `"${value}" is not a quantity: write 250m or 0.5 for CPU, 256Mi or 1Gi for memory`,
          });
        return;
      }
      if (type === 'Time' || type === 'MicroTime' || type === 'FieldsV1') return;
      return walk(def, value, path, type);
    }
    if (schema.properties || (schema.type === 'object' && !schema.additionalProperties)) {
      if (typeOf(value) !== 'object') return wrong(path, value, short(owner), owner);
      const known = Object.keys(schema.properties ?? {});
      for (const [k, v] of Object.entries(value)) {
        const sub = schema.properties?.[k];
        if (!sub) {
          if (!known.length) continue;
          const guess = closest(k, known);
          unknown.push({
            path: [...path, k],
            message: `unknown field "${pathText([...path, k])}"`,
            ...(guess ? { hint: `did you mean "${guess}"?` } : {}),
          });
        } else walk(sub, v, [...path, k], owner);
      }
      return;
    }
    if (schema.additionalProperties) {
      if (typeOf(value) !== 'object') return wrong(path, value, 'map[string]string', owner);
      for (const [k, v] of Object.entries(value)) walk(schema.additionalProperties, v, [...path, k], owner);
      return;
    }
    if (schema.type === 'array') {
      if (!Array.isArray(value)) return wrong(path, value, 'array', owner);
      value.forEach((v, i) => walk(schema.items ?? {}, v, [...path, i], owner));
      return;
    }
    if (schema.type === 'integer') {
      if (!Number.isInteger(value)) wrong(path, value, schema.format ?? 'int32', owner);
    } else if (schema.type === 'string') {
      if (typeof value !== 'string') wrong(path, value, 'string', owner);
    } else if (schema.type === 'boolean') {
      if (typeof value !== 'boolean') wrong(path, value, 'bool', owner);
    } else if (schema.type === 'number' && typeof value !== 'number') wrong(path, value, 'float64', owner);
  };
  walk({ $ref: name }, data, [], short(name));
  return { unknown, types };
}
