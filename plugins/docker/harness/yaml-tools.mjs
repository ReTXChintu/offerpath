// YAML for the Docker plugin's checks: parse with line numbers (the `yaml`
// package, eemeli/yaml, YAML 1.2 like Compose and GitHub Actions), find the
// line of any path, and validate against the official JSON schemas (the
// Compose spec and SchemaStore's GitHub workflow schema, which the pack's
// build step puts in pack-data/schemas/) with one friendly message.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { closest } from './dockerfile.mjs';

let YAML;
async function yamlLib() {
  YAML ??= (await import('yaml')).default;
  return YAML;
}

/**
 * Parses YAML text. Returns `{ ok: true, data, doc, line(path), keyLine(path),
 * node(path), style(path), has(path) }` or `{ ok: false, error: { line, message } }`.
 * Paths are arrays of keys and indexes: ['services', 'api', 'ports', 0].
 */
export async function loadYaml(text, { lineOffset = 0 } = {}) {
  const Y = await yamlLib();
  const lc = new Y.LineCounter();
  const doc = Y.parseDocument(String(text ?? ''), {
    lineCounter: lc,
    prettyErrors: false,
    merge: true,
    uniqueKeys: true,
  });
  const lineAt = (offset) => lc.linePos(offset).line + lineOffset;
  if (doc.errors.length) {
    const e = doc.errors[0];
    return {
      ok: false,
      error: { line: lineAt(e.pos?.[0] ?? 0), message: friendlyYamlError(e) },
    };
  }
  let data;
  try {
    data = doc.toJS({ maxAliasCount: 100 }) ?? null;
  } catch (e) {
    return { ok: false, error: { line: 1 + lineOffset, message: e.message } };
  }
  const node = (path) => (path.length ? doc.getIn(path, true) : doc.contents);
  /** The pair of `path` in its parent map, for the key's own line. */
  const pair = (path) => {
    const parent = node(path.slice(0, -1));
    const key = path.at(-1);
    return parent?.items?.find?.((p) => (p.key?.value ?? p.key) === key) ?? null;
  };
  /** The line of a value (or of the deepest part of the path that exists). */
  const line = (path = []) => {
    for (let n = path.length; n >= 0; n--) {
      const p = path.slice(0, n);
      const k = n ? pair(p) : null;
      const target = k?.key?.range ? k.key : node(p);
      if (target?.range) return lineAt(target.range[0]);
    }
    return 1 + lineOffset;
  };
  return {
    ok: true,
    data,
    doc,
    node,
    line,
    keyLine: line,
    has: (path) => doc.hasIn(path),
    /** The scalar's style: PLAIN, QUOTE_DOUBLE, QUOTE_SINGLE, BLOCK_LITERAL, BLOCK_FOLDED. */
    style: (path) => node(path)?.type ?? null,
  };
}

function friendlyYamlError(e) {
  const msg = String(e.message ?? e).split('\n')[0];
  if (e.code === 'TAB_AS_INDENT' || /tab/i.test(msg))
    return 'YAML does not allow tabs for indentation. Use spaces (2 per level).';
  if (e.code === 'DUPLICATE_KEY') return `${msg}. A key can appear only once in the same map.`;
  if (e.code === 'BAD_INDENT' || /indent/i.test(msg))
    return `${msg}. Check that items at the same level start in the same column.`;
  if (e.code === 'MISSING_CHAR' || e.code === 'BLOCK_AS_IMPLICIT_KEY')
    return `${msg}. Is a colon, a dash or a closing quote missing?`;
  return msg;
}

// ---- Schemas ---------------------------------------------------------------

const compiled = new Map();
const SCHEMAS = {
  compose: { file: 'compose-spec.json', draft: 2020 },
  workflow: { file: 'github-workflow.json', draft: 7 },
};

async function validator(kind, root) {
  const key = `${kind}:${root}`;
  if (compiled.has(key)) return compiled.get(key);
  const { file, draft } = SCHEMAS[kind];
  const schema = JSON.parse(readFileSync(join(root, 'pack-data', 'schemas', file), 'utf8'));
  const Ajv =
    draft === 2020 ? (await import('ajv/dist/2020.js')).default : (await import('ajv')).default;
  const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: false, verbose: true });
  const validate = ajv.compile(schema);
  validate.rootSchema = schema;
  compiled.set(key, validate);
  return validate;
}

const COMBINATORS = new Set(['oneOf', 'anyOf', 'allOf', 'if', 'then', 'else', 'not']);
const segments = (instancePath) =>
  instancePath
    .split('/')
    .slice(1)
    .map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'))
    .map((s) => (/^\d+$/.test(s) ? Number(s) : s));

const where = (path) =>
  path.length ? path.map((p) => (typeof p === 'number' ? `[${p}]` : p)).join('.').replace(/\.\[/g, '[') : 'the top level';

/** The keys a schema allows: its properties, also through allOf/anyOf/oneOf and local $refs. */
function knownKeys(schema, root, seen = new Set()) {
  if (!schema || typeof schema !== 'object' || seen.has(schema)) return [];
  seen.add(schema);
  let keys = Object.keys(schema.properties ?? {});
  if (typeof schema.$ref === 'string' && schema.$ref.startsWith('#/') && root) {
    const target = schema.$ref
      .slice(2)
      .split('/')
      .reduce((o, k) => o?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], root);
    keys = keys.concat(knownKeys(target, root, seen));
  }
  for (const k of ['allOf', 'anyOf', 'oneOf'])
    for (const sub of schema[k] ?? []) keys = keys.concat(knownKeys(sub, root, seen));
  return [...new Set(keys)];
}

/**
 * One friendly message for a list of Ajv errors: the deepest problem, an unknown
 * key with "did you mean", a wrong value with the allowed ones, a missing key.
 */
export function explainSchemaErrors(errors, y, rootSchema = null) {
  const extraKey = (e) => e.params?.additionalProperty ?? e.params?.unevaluatedProperty;
  const all = errors.filter((e) => !COMBINATORS.has(e.keyword));
  // A key whose own value failed is also reported as "unevaluated": keep the real error.
  const real = all.filter(
    (e) =>
      e.keyword !== 'unevaluatedProperties' ||
      !all.some((o) => o !== e && o.instancePath.startsWith(`${e.instancePath}/${String(extraKey(e)).replace(/~/g, '~0').replace(/\//g, '~1')}`)),
  );
  if (!real.length) return null;
  const depth = (e) => segments(e.instancePath).length + (e.params?.additionalProperty || e.params?.unevaluatedProperty ? 1 : 0);
  const max = Math.max(...real.map(depth));
  const deepest = real.filter((e) => depth(e) === max);
  const unknown = deepest.filter((e) => e.keyword === 'additionalProperties' || e.keyword === 'unevaluatedProperties');
  if (unknown.length) {
    // In oneOf branches every branch reports its own extra keys; the real
    // mistake is the key that every branch refuses.
    const count = new Map();
    for (const e of unknown) {
      const k = e.params.additionalProperty ?? e.params.unevaluatedProperty;
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    const [key] = [...count].sort((a, b) => b[1] - a[1])[0];
    const e = unknown.find((u) => (u.params.additionalProperty ?? u.params.unevaluatedProperty) === key);
    const path = segments(e.instancePath);
    const known = knownKeys(e.parentSchema, rootSchema);
    const guess = closest(key, known, 3);
    return {
      line: y ? y.line([...path, key]) : null,
      path: [...path, key],
      message: `"${key}" is not a valid key in ${where(path)}.${guess ? ` Did you mean "${guess}"?` : ''}`,
    };
  }
  const order = ['enum', 'const', 'type', 'pattern', 'required', 'minItems', 'minProperties'];
  const rank = (k) => (order.includes(k) ? order.indexOf(k) : order.length);
  deepest.sort((a, b) => rank(a.keyword) - rank(b.keyword));
  const e = deepest[0];
  const path = segments(e.instancePath);
  const line = y ? y.line(path) : null;
  if (e.keyword === 'enum')
    return {
      line,
      path,
      message: `${where(path)} must be one of: ${e.params.allowedValues.map((v) => JSON.stringify(v)).join(', ')}.`,
    };
  if (e.keyword === 'required') {
    const missing = [...new Set(deepest.filter((d) => d.keyword === 'required').map((d) => d.params.missingProperty))];
    return {
      line,
      path,
      message: `${where(path)} is missing ${missing.length > 1 ? `one of: ${missing.join(', ')}` : `"${missing[0]}"`}.`,
    };
  }
  if (e.keyword === 'type') {
    const types = [...new Set(deepest.filter((d) => d.keyword === 'type').flatMap((d) => [].concat(d.params.type)))];
    return { line, path, message: `${where(path)} should be ${types.join(' or ')}.` };
  }
  return { line, path, message: `${where(path)} ${e.message}.` };
}

/** Validates data against a schema: null when valid, else `{ line, path, message }`. */
export async function validateSchema(kind, data, y, root) {
  const validate = await validator(kind, root);
  if (validate(data)) return null;
  return explainSchemaErrors(validate.errors ?? [], y, validate.rootSchema) ?? { line: null, path: [], message: 'It does not match the schema.' };
}
