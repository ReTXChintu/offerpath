// Mappings: field types and their parameters, dynamic mapping, merging an
// update into an existing mapping, and turning a JSON document into what is
// indexed (terms, positions, values).
import { DEFAULT_FORMAT, parseDate } from './dates.mjs';
import { EsError, illegal, notModelled } from './errors.mjs';

const COMMON = ['fields', 'copy_to', 'index', 'store', 'doc_values', 'meta', 'null_value'];
const NUMERIC = [...COMMON, 'coerce', 'ignore_malformed'];
const PARAMS = {
  text: ['fields', 'copy_to', 'index', 'store', 'meta', 'analyzer', 'search_analyzer', 'norms', 'index_options', 'term_vector', 'position_increment_gap', 'eager_global_ordinals'],
  keyword: [...COMMON, 'ignore_above', 'normalizer', 'eager_global_ordinals', 'norms', 'index_options', 'split_queries_on_whitespace'],
  long: NUMERIC, integer: NUMERIC, short: NUMERIC, byte: NUMERIC, double: NUMERIC, float: NUMERIC,
  scaled_float: [...NUMERIC, 'scaling_factor'],
  boolean: COMMON,
  date: [...COMMON, 'format', 'ignore_malformed', 'locale'],
  dense_vector: ['dims', 'similarity', 'index', 'index_options', 'element_type', 'meta'],
  join: ['relations', 'eager_global_ordinals'],
  object: ['properties', 'dynamic', 'enabled'],
  nested: ['properties', 'dynamic'],
};
/** Real parameters the model leaves out. */
const OTHER_PARAMS = {
  text: ['fielddata', 'fielddata_frequency_filter', 'index_prefixes', 'index_phrases', 'search_quote_analyzer', 'similarity'],
  keyword: ['similarity', 'script', 'on_script_error'],
  object: ['subobjects'],
  nested: ['include_in_parent', 'include_in_root'],
};
const OTHER_TYPES = ['aggregate_metric_double', 'alias', 'annotated_text', 'binary', 'completion', 'constant_keyword', 'date_nanos', 'date_range', 'double_range', 'flattened', 'float_range', 'geo_point', 'geo_shape', 'half_float', 'histogram', 'integer_range', 'ip', 'ip_range', 'long_range', 'match_only_text', 'murmur3', 'percolator', 'point', 'rank_feature', 'rank_features', 'search_as_you_type', 'semantic_text', 'shape', 'sparse_vector', 'token_count', 'unsigned_long', 'version', 'wildcard'];
/** These can't change after the field exists. */
const FIXED = ['analyzer', 'index', 'doc_values', 'store', 'format', 'normalizer', 'scaling_factor', 'similarity', 'dims', 'null_value', 'norms', 'position_increment_gap', 'index_options', 'term_vector'];
const DEFAULTS = { analyzer: 'default', index: true, doc_values: true, store: false, format: DEFAULT_FORMAT, normalizer: null, null_value: null, norms: true, position_increment_gap: -1, similarity: 'BM25' };
const INTEGERS = { long: [-(2 ** 63), 2 ** 63], integer: [-(2 ** 31), 2 ** 31 - 1], short: [-32768, 32767], byte: [-128, 127] };
export const isNumber = (type) => type in INTEGERS || ['double', 'float', 'scaled_float'].includes(type);

const mapperError = (reason, wrapped = true) =>
  new EsError(400, 'mapper_parsing_exception', wrapped ? `Failed to parse mapping: ${reason}` : reason, wrapped ? { caused_by: { type: 'mapper_parsing_exception', reason }, root_cause: [{ type: 'mapper_parsing_exception', reason }] } : {});

const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Checks one field definition and gives it back as GET _mapping shows it. */
function field(name, def, analysis, inFields = false) {
  if (typeof def !== 'object' || def === null || Array.isArray(def)) throw mapperError(`Expected map for property [fields] on field [${name}] but got a class ${typeof def === 'string' ? 'java.lang.String' : 'java.lang.Object'}`);
  const type = def.type ?? (def.properties || !Object.keys(def).length || 'enabled' in def || 'dynamic' in def ? 'object' : undefined);
  if (type === undefined) throw mapperError(`No type specified for field [${name}]`);
  if (OTHER_TYPES.includes(type)) throw notModelled(`the field type [${type}]`, `It has ${Object.keys(PARAMS).join(', ')}.`);
  if (!Object.hasOwn(PARAMS, type)) throw mapperError(`The mapper type [${type}] declared on field [${name}] does not exist. It might have been created within a future version or requires a plugin to be installed. Check the documentation.`);
  const out = type === 'object' ? {} : { type };
  for (const [k, v] of Object.entries(def)) {
    if (k === 'type') continue;
    if (OTHER_PARAMS[type]?.includes(k)) throw notModelled(`the mapping parameter [${k}]`);
    if (!PARAMS[type].includes(k)) throw mapperError(`unknown parameter [${k}] on mapper [${name}] of type [${type}]`);
    if (k === 'properties') out.properties = properties(v, analysis, name);
    else if (k === 'fields') {
      if (inFields) throw mapperError(`Found fields in multi-field [${name}]`);
      out.fields = sorted(Object.fromEntries(Object.entries(v).map(([n, d]) => [n, field(n, d, analysis, true)])));
    } else if (k === 'dynamic') out.dynamic = dynamicOf(v);
    else if (k === 'copy_to') out.copy_to = Array.isArray(v) ? v : [v];
    else out[k] = v;
  }
  for (const k of ['analyzer', 'search_analyzer'])
    if (out[k] !== undefined && !analysis.get(out[k])) {
      const reason = `analyzer [${out[k]}] has not been configured in mappings`;
      throw new EsError(400, 'mapper_parsing_exception', `Failed to parse mapping: ${reason}`, { caused_by: { type: 'illegal_argument_exception', reason } });
    }
  if (out.search_analyzer && !out.analyzer && type === 'text') throw mapperError(`analyzer on field [${name}] must be set when search_analyzer is set`);
  if (out.normalizer !== undefined && !analysis.normalizer(out.normalizer)) throw mapperError(`normalizer [${out.normalizer}] not found for field [${name}]`);
  if (type === 'scaled_float' && !(out.scaling_factor > 0)) throw mapperError(`Field [scaling_factor] is required`);
  if (type === 'dense_vector') {
    if (out.element_type && out.element_type !== 'float') throw notModelled(`dense vectors of [${out.element_type}]`);
    if (out.similarity && !['cosine', 'dot_product', 'l2_norm', 'max_inner_product'].includes(out.similarity)) throw mapperError(`Unknown value [${out.similarity}] for field [similarity] - accepted values are [cosine, dot_product, l2_norm, max_inner_product]`);
  }
  if (type === 'date' && out.format) parseDate('2026-01-01', out.format);
  return out;
}
const dynamicOf = (v) => {
  const s = String(v);
  if (s === 'runtime') throw notModelled('dynamic: runtime');
  if (!['true', 'false', 'strict'].includes(s)) throw mapperError(`No enum constant org.elasticsearch.index.mapper.ObjectMapper.Dynamic.${s.toUpperCase()}`);
  return s;
};
function properties(props, analysis, inside) {
  const out = {};
  for (const [name, def] of Object.entries(props)) {
    if (!name.trim()) throw mapperError('field name cannot be an empty string');
    const made = field(name, def, analysis);
    if (inside && made.type === 'nested' && nestedAncestors.has(inside)) throw notModelled('nested fields inside nested fields');
    // "a.b" in a mapping is the object a with the field b.
    const parts = name.split('.');
    let at = out;
    for (const p of parts.slice(0, -1)) at = (at[p] ??= { properties: {} }).properties ??= {};
    at[parts.at(-1)] = made;
  }
  return sorted(out);
}
const nestedAncestors = new Set();

export function parseMapping(body, analysis) {
  const out = {};
  for (const [k, v] of Object.entries(body ?? {})) {
    if (k === 'properties') out.properties = properties(v, analysis);
    else if (k === 'dynamic') out.dynamic = dynamicOf(v);
    else if (['_source', '_routing', '_meta', 'date_detection', 'numeric_detection'].includes(k)) out[k] = v;
    else if (['dynamic_templates', 'runtime', 'dynamic_date_formats', '_data_stream_timestamp', '_size', 'subobjects'].includes(k)) throw notModelled(`the mapping setting [${k}]`);
    else throw mapperError(`Root mapping definition has unsupported parameters:  [${k} : ${JSON.stringify(v)}]`);
  }
  const order = {};
  for (const k of ['dynamic', '_meta', '_routing', '_source', 'date_detection', 'numeric_detection', 'properties']) if (out[k] !== undefined) order[k] = out[k];
  return order;
}

/** `update` merged into `old`. The rules: new fields and new multi-fields are fine, a field that exists keeps its type. */
export function mergeMapping(old, update) {
  const objects = (a, b, prefix) => {
    const out = { ...a };
    for (const [name, def] of Object.entries(b ?? {})) {
      const path = prefix + name;
      if (!a?.[name]) {
        out[name] = def;
        continue;
      }
      const was = a[name];
      const t1 = was.type ?? 'object';
      const t2 = def.type ?? 'object';
      if (t1 !== t2) {
        if (t1 === 'object' && t2 === 'nested') throw illegal(`can't merge a non-nested mapping [${path}] with a nested mapping`);
        if (t1 === 'nested' && t2 === 'object') throw illegal(`can't merge a nested mapping [${path}] with a non-nested mapping`);
        if (t1 === 'object') throw illegal(`can't merge a non object mapping [${path}] with an object mapping`);
        if (t2 === 'object') throw illegal(`can't merge a non object mapping [${path}] with an object mapping`);
        throw illegal(`mapper [${path}] cannot be changed from type [${t1}] to [${t2}]`);
      }
      if (t1 === 'object' || t1 === 'nested') {
        out[name] = { ...was, ...def, ...(was.properties || def.properties ? { properties: objects(was.properties ?? {}, def.properties, `${path}.`) } : {}) };
        continue;
      }
      const conflicts = FIXED.filter((k) => JSON.stringify(was[k] ?? DEFAULTS[k]) !== JSON.stringify(def[k] ?? DEFAULTS[k])).map((k) => `\tCannot update parameter [${k}] from [${was[k] ?? DEFAULTS[k]}] to [${def[k] ?? DEFAULTS[k]}]`);
      if (conflicts.length) throw illegal(`Mapper for [${path}] conflicts with existing mapper:\n${conflicts.join('\n')}`);
      out[name] = { ...def, ...(was.fields || def.fields ? { fields: objects(was.fields ?? {}, def.fields, `${path}.`) } : {}) };
    }
    return sorted(out);
  };
  const out = { ...old, ...update };
  if (old.properties || update.properties) out.properties = objects(old.properties ?? {}, update.properties, '');
  const order = {};
  for (const k of ['dynamic', '_meta', '_routing', '_source', 'date_detection', 'numeric_detection', 'properties']) if (out[k] !== undefined) order[k] = out[k];
  return order;
}

/** All fields by full name, multi-fields too: { name, type, def, nested: the nested path it is in, or '' }. */
export function fieldsOf(mapping) {
  const out = new Map();
  const walk = (props, prefix, nested) => {
    for (const [name, def] of Object.entries(props ?? {})) {
      const path = prefix + name;
      const type = def.type ?? 'object';
      out.set(path, { name: path, type, def, nested });
      if (type === 'object' || type === 'nested') {
        if (type === 'nested' && nested) throw notModelled('nested fields inside nested fields');
        walk(def.properties, `${path}.`, type === 'nested' ? path : nested);
      }
      for (const [sub, d] of Object.entries(def.fields ?? {})) out.set(`${path}.${sub}`, { name: `${path}.${sub}`, type: d.type, def: d, nested, parent: path });
    }
  };
  walk(mapping.properties, '', '');
  return out;
}

const javaText = (v) => (Array.isArray(v) ? `[${v.map(javaText).join(', ')}]` : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${k}=${javaText(x)}`).join(', ')}}` : String(v));
const javaNumber = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** One JSON value as the number, boolean, date or text a field keeps. Throws { reason, type } when it doesn't fit. */
export function convert(f, value) {
  const bad = (reason, type = 'illegal_argument_exception', caused_by) => Object.assign(new Error(reason), { cause: { type, reason, ...(caused_by ? { caused_by } : {}) } });
  const { type, def } = f;
  if (isNumber(type)) {
    let n = value;
    if (typeof value === 'string') {
      if (def.coerce === false) throw bad(`${type[0].toUpperCase()}${type.slice(1)} value passed as String`);
      if (!/^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(value)) throw bad(value.trim() ? `For input string: "${value}"` : 'empty String', type === 'long' ? 'illegal_argument_exception' : 'number_format_exception');
      n = Number(value);
    } else if (typeof value !== 'number') throw bad(`For input string: "${value}"`, type === 'long' ? 'illegal_argument_exception' : 'number_format_exception');
    if (type in INTEGERS) {
      const [min, max] = INTEGERS[type];
      if (n < min || n > max) throw bad(`Value [${value}] is out of range for ${type === 'integer' ? 'an' : 'a'} ${type}`);
      if (!Number.isInteger(n) && def.coerce === false) throw bad(`${n} cannot be converted to ${type[0].toUpperCase()}${type.slice(1)} without data loss`);
      return Math.trunc(n);
    }
    if (type === 'float') return Math.fround(n);
    if (type === 'scaled_float') return Math.round(n * def.scaling_factor) / def.scaling_factor;
    return n;
  }
  if (type === 'boolean') {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false' || value === '') return false;
    throw bad(`Failed to parse value [${value}] as only [true] or [false] are allowed.`);
  }
  if (type === 'date') {
    const format = def.format ?? DEFAULT_FORMAT;
    const ms = parseDate(value, format);
    if (ms === undefined) throw bad(`failed to parse date field [${value}] with format [${format}]`, 'illegal_argument_exception', { type: 'date_time_parse_exception', reason: format.includes('||') ? 'Failed to parse with all enclosed parsers' : `Text '${value}' could not be parsed at index 0` });
    return ms;
  }
  return String(value);
}

/**
 * A document as it is indexed: `{ fields, nested: Map(path → units), ignored }`, and
 * `mapping` when new fields were added on the way. A field is `{ terms: Map(term →
 * { freq, positions }), length, values }`; text has no values, numbers and dates no terms.
 */
export function parseDocument(source, { id, routing, mapping, analysis, where }) {
  if (typeof source !== 'object' || source === null || Array.isArray(source)) throw new EsError(400, 'document_parsing_exception', '[1:1] failed to parse: Malformed content, must start with an object');
  let fields = fieldsOf(mapping);
  let current = mapping;
  const spot = (path, part = 'value') => `[${where[part](path).join(':')}]`;
  const failAt = (path, reason, caused_by, type = 'document_parsing_exception', part = 'value') => new EsError(400, type, `${spot(path, part)} ${reason}`, caused_by ? { caused_by } : {});
  const root = { fields: new Map() };
  const nested = new Map();
  const ignored = new Set();

  const add = (unit, name, f, value) => {
    const e = unit.fields.get(name) ?? { terms: undefined, values: [], length: 0, next: 0 };
    unit.fields.set(name, e);
    if (f.type === 'text') {
      e.terms ??= new Map();
      const gap = e.text ? Number(f.def.position_increment_gap ?? 100) : 0;
      e.text = true;
      let last = -1;
      let base = e.next + gap;
      let at = -1;
      for (const t of analysis.get(f.def.analyzer ?? 'standard')(value)) {
        at = base + t.position;
        const term = e.terms.get(t.token) ?? { freq: 0, positions: [] };
        term.freq++;
        term.positions.push(at);
        e.terms.set(t.token, term);
        if (t.position !== last) e.length++;
        last = t.position;
      }
      if (at >= 0) e.next = at + 1;
      base = 0;
      return;
    }
    e.values.push(value);
    if (f.type === 'keyword' || f.type === 'boolean') {
      e.terms ??= new Map();
      const term = String(value);
      if (!e.terms.has(term)) {
        e.terms.set(term, { freq: 1, positions: [] });
        e.length++;
      }
    }
  };

  const put = (unit, name, f, raw, path) => {
    let value = raw;
    if (value === null || value === undefined) {
      if (f.def.null_value === undefined) return;
      value = f.def.null_value;
    }
    if (f.type === 'join') return join(unit, name, f, value, path);
    if (f.type === 'dense_vector') return vector(unit, name, f, value, path);
    if (typeof value === 'object') {
      const [l, c] = where.value(path);
      throw failAt(path, `failed to parse field [${name}] of type [${f.type}] in document with id '${id}'. Preview of field's value: '${javaText(value)}'`, { type: 'illegal_argument_exception', reason: `Expected text at ${l}:${c} but found START_OBJECT` }, undefined, 'end');
    }
    if (f.type === 'keyword') {
      const s = String(value);
      if (f.def.ignore_above !== undefined && s.length > f.def.ignore_above) ignored.add(name);
      else add(unit, name, f, f.def.normalizer ? analysis.normalizer(f.def.normalizer)(s) : s);
    } else if (f.type === 'text') add(unit, name, f, String(value));
    else {
      let v;
      try {
        v = convert(f, value);
      } catch (e) {
        if (!e.cause) throw e;
        if (f.def.ignore_malformed === true || f.def.ignore_malformed === 'true') {
          ignored.add(name);
          return;
        }
        throw failAt(path, `failed to parse field [${name}] of type [${f.type}] in document with id '${id}'. Preview of field's value: '${javaText(value)}'`, e.cause);
      }
      add(unit, name, f, v);
    }
    for (const sub of Object.keys(f.def.fields ?? {})) put(unit, `${name}.${sub}`, fields.get(`${name}.${sub}`), raw, path);
    for (const to of f.def.copy_to ?? []) {
      const target = fields.get(to);
      if (target) put(unit, to, target, raw, path);
    }
  };

  const join = (unit, name, f, value, path) => {
    const kind = typeof value === 'object' ? value.name : String(value);
    const relations = Object.entries(f.def.relations ?? {}).flatMap(([p, c]) => (Array.isArray(c) ? c : [c]).map((x) => [p, x]));
    const parentOf = relations.find(([, c]) => c === kind)?.[0];
    const fail = (reason) => failAt(path, `failed to parse: ${reason}`, { type: 'illegal_argument_exception', reason }, undefined, 'end');
    if (!parentOf && !relations.some(([p]) => p === kind)) throw fail(`unknown join name [${kind}] for field [${name}]`);
    if (parentOf) {
      if (value.parent === undefined) throw fail(`[parent] is missing for join field [${name}]`);
      if (routing === undefined) throw fail(`[routing] is missing for join field [${name}]`);
    }
    add(unit, name, { type: 'keyword', def: {} }, kind);
    unit.join = { field: name, kind, parent: parentOf ? String(value.parent) : undefined };
  };

  const vector = (unit, name, f, value, path) => {
    const fail = (reason, part) => failAt(path, `failed to parse: ${reason}`, { type: 'illegal_argument_exception', reason }, undefined, part);
    if (!Array.isArray(value)) throw fail(`The [dense_vector] field [${name}] in doc [document with id '${id}'] needs an array of numbers`);
    if (f.def.dims !== undefined && value.length !== f.def.dims) throw fail(`The [dense_vector] field [${name}] in doc [document with id '${id}'] has a different number of dimensions [${value.length}] than defined in the mapping [${f.def.dims}]`, 'end');
    const size = Math.hypot(...value);
    const preview = `Preview of invalid vector: [${value.slice(0, 5).map(javaNumber).join(', ')}${value.length > 5 ? ', ...' : ''}]`;
    if ((f.def.similarity ?? 'cosine') === 'cosine' && size === 0) throw fail(`The [cosine] similarity does not support vectors with zero magnitude. ${preview}`, 'end');
    if (f.def.similarity === 'dot_product' && Math.abs(size * size - 1) > 1e-3) throw fail(`The [dot_product] similarity can only be used with unit-length vectors. ${preview}`, 'end');
    add(unit, name, f, value.map(Number));
  };

  /** A field nobody has mapped: added, ignored or refused, as `dynamic` says. */
  const introduce = (name, value, dynamic, path, inside) => {
    if (dynamic === 'strict') throw failAt(path, `mapping set to strict, dynamic introduction of [${name.slice(name.lastIndexOf('.') + 1)}] within [${inside || '_doc'}] is not allowed`, null, 'strict_dynamic_mapping_exception');
    if (dynamic === 'false') return null;
    const sample = Array.isArray(value) ? value.flat(9).find((v) => v !== null) : value;
    if (sample === null || sample === undefined) return null;
    const def =
      typeof sample === 'boolean' ? { type: 'boolean' }
      : typeof sample === 'number' ? { type: Number.isInteger(sample) ? 'long' : 'float' }
      : typeof sample === 'object' ? { properties: {} }
      : current.date_detection !== false && /^\d{4}([-/]\d{2}[-/]\d{2})/.test(sample) && (parseDate(sample, 'strict_date_optional_time') !== undefined || parseDate(sample, 'yyyy/MM/dd HH:mm:ss||yyyy/MM/dd') !== undefined)
        ? sample.includes('/') ? { type: 'date', format: 'yyyy/MM/dd HH:mm:ss||yyyy/MM/dd||epoch_millis' } : { type: 'date' }
      : { type: 'text', fields: { keyword: { type: 'keyword', ignore_above: 256 } } };
    const update = {};
    let at = update;
    const parts = name.split('.');
    parts.forEach((p, i) => {
      at.properties = { [p]: i === parts.length - 1 ? def : keepType(parts.slice(0, i + 1).join('.')) };
      at = at.properties[p];
    });
    current = mergeMapping(current, update);
    fields = fieldsOf(current);
    return fields.get(name);
  };
  const keepType = (path) => (fields.get(path)?.type === 'nested' ? { type: 'nested' } : {});

  const walk = (unit, object, prefix, dynamic, path) => {
    for (const [key, value] of Object.entries(object)) {
      const name = prefix + key;
      const here = [...path, key];
      if (key.includes('.') && !fields.get(name)) {
        // "a.b": 1 is the same as "a": { "b": 1 }.
        const [first, ...rest] = key.split('.');
        const parent = fields.get(prefix + first);
        if (!parent || parent.type === 'object' || parent.type === 'nested') {
          const f = fields.get(name) ?? introduce(name, value, parent?.def.dynamic ?? dynamic, here, rest.length > 1 ? undefined : prefix.slice(0, -1));
          if (f) one(unit, name, f, value, dynamic, here);
          continue;
        }
      }
      const f = fields.get(name) ?? introduce(name, value, dynamic, here, prefix.slice(0, -1));
      if (f) one(unit, name, f, value, dynamic, here);
    }
  };
  const one = (unit, name, f, value, dynamic, path) => {
    if (f.type === 'object' || f.type === 'nested') {
      if (f.def.enabled === false || value === null) return;
      const list = Array.isArray(value) ? value.flat(9) : [value];
      list.forEach((v, i) => {
        if (v === null) return;
        const at = Array.isArray(value) ? [...path, i] : path;
        if (typeof v !== 'object') throw failAt(at, `object mapping for [${name}] tried to parse field [${name.slice(name.lastIndexOf('.') + 1)}] as object, but found a concrete value`);
        let target = unit;
        if (f.type === 'nested') {
          target = { fields: new Map(), source: v, offset: i };
          if (!nested.has(name)) nested.set(name, []);
          nested.get(name).push(target);
        }
        walk(target, v, `${name}.`, f.def.dynamic ?? dynamic, at);
      });
      return;
    }
    if (Array.isArray(value) && f.type !== 'dense_vector') value.flat(9).forEach((v, i) => put(unit, name, f, v, [...path, i]));
    else put(unit, name, f, value, path);
  };
  walk(root, source, '', current.dynamic ?? 'true', []);
  return { fields: root.fields, join: root.join, nested, ignored: [...ignored], mapping: current === mapping ? null : current };
}
