// Aggregations. Every shard works out its own part (`collect`), and the parts
// are put together afterwards (`reduce`): that is why a terms aggregation over
// several shards can be a little wrong, here as in the real thing.
import { DEFAULT_FORMAT, addUnits, dateMath, duration, floorTo, formatDate, offsetOf, parseDate } from './dates.mjs';
import { illegal, notModelled, parsing, xcontent } from './errors.mjs';
import { isNumber } from './mapping.mjs';
import { build, parseQuery } from './query.mjs';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const METRICS = ['avg', 'sum', 'min', 'max', 'stats', 'value_count', 'cardinality', 'percentiles', 'top_hits'];
const OPTIONS = {
  terms: ['field', 'size', 'shard_size', 'order', 'min_doc_count', 'shard_min_doc_count', 'include', 'exclude', 'missing', 'show_term_doc_count_error', 'execution_hint', 'collect_mode'],
  date_histogram: ['field', 'calendar_interval', 'fixed_interval', 'time_zone', 'format', 'min_doc_count', 'extended_bounds', 'keyed', 'missing', 'order'],
  histogram: ['field', 'interval', 'min_doc_count', 'extended_bounds', 'offset', 'keyed', 'missing', 'order'],
  range: ['field', 'ranges', 'keyed'],
  date_range: ['field', 'ranges', 'format', 'keyed', 'time_zone'],
  filter: null,
  filters: ['filters', 'other_bucket', 'other_bucket_key'],
  global: [],
  missing: ['field'],
  nested: ['path'],
  reverse_nested: ['path'],
  composite: ['size', 'sources', 'after'],
  avg: ['field', 'missing'], sum: ['field', 'missing'], min: ['field', 'missing', 'format'], max: ['field', 'missing', 'format'], stats: ['field', 'missing'], value_count: ['field'],
  cardinality: ['field', 'precision_threshold', 'missing'],
  percentiles: ['field', 'percents', 'keyed', 'tdigest', 'missing'],
  top_hits: ['size', 'from', 'sort', '_source', 'highlight', 'explain', 'version'],
};
const NOT_HERE = { terms: ['script'], date_histogram: ['offset', 'hard_bounds', 'interval'], histogram: ['hard_bounds'], percentiles: ['hdr'], reverse_nested: ['path'], date_range: ['missing'] };
const OTHER_AGGS = ['adjacency_matrix', 'auto_date_histogram', 'avg_bucket', 'boxplot', 'bucket_correlation', 'bucket_script', 'bucket_selector', 'bucket_sort', 'categorize_text', 'children', 'cumulative_cardinality', 'cumulative_sum', 'derivative', 'diversified_sampler', 'extended_stats', 'extended_stats_bucket', 'frequent_item_sets', 'geo_bounds', 'geo_centroid', 'geo_distance', 'geohash_grid', 'geotile_grid', 'ip_prefix', 'ip_range', 'matrix_stats', 'max_bucket', 'median_absolute_deviation', 'min_bucket', 'moving_fn', 'multi_terms', 'normalize', 'parent', 'percentile_ranks', 'percentiles_bucket', 'random_sampler', 'rare_terms', 'rate', 'sampler', 'scripted_metric', 'serial_diff', 'significant_terms', 'significant_text', 'stats_bucket', 'string_stats', 'sum_bucket', 'time_series', 't_test', 'top_metrics', 'variable_width_histogram', 'weighted_avg'];

/** Checks the shape of an aggs object: a list of { name, type, body, subs }. */
export function parseAggs(json, loc, path) {
  if (!isObject(json)) throw parsing('Expected [START_OBJECT] under [aggs]');
  return Object.entries(json).map(([name, def]) => {
    const here = [...path, name];
    if (!isObject(def)) throw parsing(`Expected [START_OBJECT] under [${name}], but got a [VALUE] in [${name}]`);
    const subKey = def.aggs !== undefined ? 'aggs' : 'aggregations';
    const types = Object.keys(def).filter((k) => !['aggs', 'aggregations', 'meta'].includes(k));
    if (!types.length) throw parsing(`Missing definition for aggregation [${name}]`);
    if (types.length > 1) throw parsing(`Found two aggregation type definitions in [${name}]: [${types[0]}] and [${types[1]}]`);
    const [type] = types;
    if (OTHER_AGGS.includes(type)) throw notModelled(`the [${type}] aggregation`, `It has ${Object.keys(OPTIONS).join(', ')}.`);
    if (!Object.hasOwn(OPTIONS, type)) {
      const [line, col] = loc.value([...here, type]);
      throw parsing(`Unknown aggregation type [${type}]`, { line, col, caused_by: { type: 'named_object_not_found_exception', reason: `[${line}:${col}] unknown field [${type}]` } });
    }
    const body = def[type];
    if (OPTIONS[type])
      for (const k of Object.keys(body)) {
        if (NOT_HERE[type]?.includes(k)) throw notModelled(`the option [${k}] of the ${type} aggregation`);
        if (!OPTIONS[type].includes(k)) throw xcontent(`[${loc.key([...here, type, k]).join(':')}] [${type}] unknown field [${k}]`);
      }
    if (OPTIONS[type]?.includes('field') && body.field === undefined) throw illegal('Required one of fields [field, script], but none were specified.');
    const a = { name, type, body, subs: def[subKey] ? parseAggs(def[subKey], loc, [...here, subKey]) : [] };
    if (METRICS.includes(type) && a.subs.length) throw parsing(`Aggregator [${name}] of type [${type}] cannot accept sub-aggregations`);
    if (type === 'filter') a.query = parseQuery(body, loc, [...here, type]);
    if (type === 'filters') {
      a.keyed = !Array.isArray(body.filters);
      a.queries = Object.entries(body.filters).map(([k, q]) => [k, parseQuery(q, loc, [...here, type, 'filters', k])]);
    }
    if (type === 'date_histogram') a.step = interval(body, loc, [...here, type]);
    if (type === 'terms' && body.size !== undefined && !(Number(body.size) > 0)) throw xcontent(`[${loc.value([...here, type, 'size']).join(':')}] [terms] failed to parse field [size]`, { caused_by: { type: 'illegal_argument_exception', reason: `[size] must be greater than 0. Found [${body.size}] in [${name}]` } });
    return a;
  });
}
const CALENDAR = { minute: 'minute', '1m': 'minute', hour: 'hour', '1h': 'hour', day: 'day', '1d': 'day', week: 'week', '1w': 'week', month: 'month', '1M': 'month', quarter: 'quarter', '1q': 'quarter', year: 'year', '1y': 'year', second: 'second', '1s': 'second' };
function interval(body, loc, path) {
  const { calendar_interval: c, fixed_interval: x } = body;
  if (c !== undefined && x !== undefined) throw illegal('Cannot use [fixed_interval] with [calendar_interval] configuration option.');
  if (c !== undefined) {
    if (!CALENDAR[c]) throw xcontent(`[${loc.value([...path, 'calendar_interval']).join(':')}] [date_histogram] failed to parse field [calendar_interval]`, { caused_by: { type: 'illegal_argument_exception', reason: `The supplied interval [${c}] could not be parsed as a calendar interval.` } });
    return { unit: CALENDAR[c] };
  }
  if (x !== undefined) return { ms: duration(x, 'date_histogram.fixedInterval') };
  return null;
}

/**
 * Collects on one shard. `docs` is a list of [segment, unit]; `scope` the nested
 * path they are in. `env`: { index, reader, live, hits(docs, body, scope) }.
 */
export function collect(aggs, env, docs, scope = '') {
  return Object.fromEntries(aggs.map((a) => [a.name, collectOne(a, env, docs, scope)]));
}
function fieldOf(a, env, name = a.body.field) {
  const f = env.index.fields.get(name);
  if (!f) return undefined;
  if (f.type === 'text')
    throw illegal(`Fielddata is disabled on [${name}] in [${env.index.name}]. Text fields are not optimised for operations that require per-document field data like aggregations and sorting, so these operations are disabled by default. Please use a keyword field instead. Alternatively, set fielddata=true on [${name}] in order to load field data by uninverting the inverted index. Note that this can use significant memory.`);
  const numeric = isNumber(f.type) || f.type === 'date' || f.type === 'boolean';
  const wants = ['avg', 'sum', 'min', 'max', 'stats', 'percentiles', 'histogram', 'range'].includes(a.type) ? numeric : a.type === 'date_histogram' || a.type === 'date_range' ? f.type === 'date' : true;
  if (!wants || ['object', 'nested', 'dense_vector'].includes(f.type)) throw illegal(`Field [${name}] of type [${f.type}] is not supported for aggregation [${a.type}]`);
  if (f.def.doc_values === false) throw illegal(`Can't load fielddata on [${name}] because fielddata is unsupported on fields of type [${f.type}]. Use doc values instead.`);
  return f;
}
/** A document's values of a field, as an aggregation reads them: keywords sorted and once each. */
function reader(a, env, scope, name = a.body.field) {
  const f = fieldOf(a, env, name);
  const missing = a.body.missing === undefined ? [] : [f?.type === 'date' ? parseDate(a.body.missing, f.def.format) : a.body.missing];
  return (s, u) => {
    const e = f && env.reader.scope(s, scope).units[u].fields.get(name);
    if (!e?.values.length) return missing;
    if (typeof e.values[0] === 'string') return [...new Set(e.values)];
    return e.values.map(Number);
  };
}
const bucketsBy = (docs, keysOf) => {
  const out = new Map();
  for (const [s, u] of docs) for (const k of new Set(keysOf(s, u))) (out.get(k) ?? out.set(k, []).get(k)).push([s, u]);
  return out;
};

function collectOne(a, env, docs, scope) {
  const subs = (list, within = scope) => collect(a.subs, env, list, within);
  const { body, type } = a;
  switch (type) {
    case 'terms': {
      const f = fieldOf(a, env);
      const keep = filterOf(body);
      const found = bucketsBy(docs, reader(a, env, scope));
      let buckets = [...found].filter(([k]) => keep(String(k))).map(([key, list]) => ({ key, count: list.length, subs: subs(list) }));
      buckets.sort(compareBuckets(a));
      const size = Number(body.size ?? 10);
      const shardSize = Math.max(size, Number(body.shard_size ?? Math.trunc(size * 1.5) + 10));
      const cut = buckets.slice(shardSize);
      buckets = buckets.slice(0, shardSize);
      const byCount = orderOf(a)[0][0] === '_count' && orderOf(a)[0][1] === 'desc';
      const byKey = orderOf(a)[0][0] === '_key';
      const error = !cut.length || byKey ? 0 : byCount ? buckets.at(-1).count : -1;
      return { type, field: f, buckets, other: cut.reduce((n, b) => n + b.count, 0), error };
    }
    case 'date_histogram': {
      if (!a.step) throw illegal('Invalid interval specified, must be non-null and non-empty');
      const read = reader(a, env, scope);
      const zone = body.time_zone;
      const start = a.step.unit ? (v) => floorTo(v, a.step.unit, zone) : (v) => Math.floor((v + offsetOf(zone, v)) / a.step.ms) * a.step.ms - offsetOf(zone, v);
      const f = fieldOf(a, env);
      return { type, field: f, buckets: [...bucketsBy(docs, (s, u) => read(s, u).map(start))].map(([key, list]) => ({ key, count: list.length, subs: subs(list) })) };
    }
    case 'histogram': {
      const step = Number(body.interval);
      if (!(step > 0)) throw illegal('[interval] must be >0 for histogram aggregation [' + a.name + ']');
      const offset = Number(body.offset ?? 0);
      const read = reader(a, env, scope);
      return { type, buckets: [...bucketsBy(docs, (s, u) => read(s, u).map((v) => Math.floor((v - offset) / step) * step + offset))].map(([key, list]) => ({ key, count: list.length, subs: subs(list) })) };
    }
    case 'range':
    case 'date_range': {
      const f = fieldOf(a, env);
      const read = reader(a, env, scope);
      const format = body.format ?? f?.def.format ?? DEFAULT_FORMAT;
      const edge = (v) => (v === undefined || v === null ? undefined : type === 'range' ? Number(v) : dateMath(v, { format, zone: body.time_zone }));
      const show = (v) => (v === undefined ? '*' : type === 'range' ? (Number.isInteger(v) ? v.toFixed(1) : String(v)) : formatDate(v, format, body.time_zone));
      if (!Array.isArray(body.ranges) || !body.ranges.length) throw illegal('No [ranges] specified for the [' + a.name + '] aggregation');
      const buckets = body.ranges.map((r) => {
        const [from, to] = [edge(r.from), edge(r.to)];
        const list = docs.filter(([s, u]) => read(s, u).some((v) => (from === undefined || v >= from) && (to === undefined || v < to)));
        const text = type === 'date_range' ? { ...(from === undefined ? {} : { from_as_string: show(from) }), ...(to === undefined ? {} : { to_as_string: show(to) }) } : {};
        return { key: r.key ?? `${show(from)}-${show(to)}`, from, to, text, count: list.length, subs: subs(list) };
      });
      buckets.sort((x, y) => (x.from ?? -Infinity) - (y.from ?? -Infinity) || (x.to ?? Infinity) - (y.to ?? Infinity));
      return { type, buckets };
    }
    case 'filter':
    case 'filters': {
      const match = (node) => {
        const q = build(node, env.index, { scope });
        const seen = new Map();
        return ([s, u]) => (seen.get(s) ?? seen.set(s, q.run(env.reader, s)).get(s)).has(u);
      };
      if (type === 'filter') {
        const list = docs.filter(match(a.query));
        return { type, count: list.length, subs: subs(list) };
      }
      const tests = a.queries.map(([key, n]) => [key, match(n)]);
      const buckets = tests.map(([key, test]) => {
        const list = docs.filter(test);
        return { key, count: list.length, subs: subs(list) };
      });
      if (body.other_bucket || body.other_bucket_key) {
        const list = docs.filter((d) => !tests.some(([, test]) => test(d)));
        buckets.push({ key: body.other_bucket_key ?? '_other_', count: list.length, subs: subs(list) });
      }
      return { type, buckets };
    }
    case 'global': {
      const list = env.live();
      return { type, count: list.length, subs: subs(list, '') };
    }
    case 'missing': {
      const read = reader(a, env, scope);
      const list = docs.filter(([s, u]) => !read(s, u).length);
      return { type, count: list.length, subs: subs(list) };
    }
    case 'nested': {
      const f = env.index.fields.get(body.path);
      const wanted = new Map();
      for (const [s, u] of docs) (wanted.get(s) ?? wanted.set(s, new Set()).get(s)).add(u);
      const list = f?.type === 'nested' ? [...wanted].flatMap(([s, set]) => env.reader.scope(s, body.path).units.flatMap((x, i) => (set.has(x.doc) ? [[s, i]] : []))) : [];
      return { type, count: list.length, subs: subs(list, body.path) };
    }
    case 'reverse_nested': {
      if (!scope) throw illegal(`Reverse nested aggregation [${a.name}] can only be used inside a [nested] aggregation`);
      const seen = new Set();
      const list = [];
      for (const [s, u] of docs) {
        const d = env.reader.scope(s, scope).units[u].doc;
        if (!seen.has(`${s}/${d}`)) list.push([s, d]);
        seen.add(`${s}/${d}`);
      }
      return { type, count: list.length, subs: subs(list, '') };
    }
    case 'composite': {
      const sources = sourcesOf(a, env, scope);
      const found = new Map();
      for (const [s, u] of docs) {
        let keys = [[]];
        for (const src of sources) keys = keys.flatMap((k) => [...new Set(src.read(s, u))].map((v) => [...k, v]));
        for (const k of keys) {
          const id = JSON.stringify(k);
          (found.get(id) ?? found.set(id, { key: k, docs: [] }).get(id)).docs.push([s, u]);
        }
      }
      return { type, sources, buckets: [...found.values()].map((b) => ({ key: b.key, count: b.docs.length, subs: subs(b.docs) })) };
    }
    case 'top_hits':
      return { type, hits: env.hits(docs, a.body, scope) };
    default: {
      // A number out of numbers: keep what the pieces need to be joined.
      const f = fieldOf(a, env);
      const read = reader(a, env, scope);
      return { type, field: f, values: docs.flatMap(([s, u]) => read(s, u)) };
    }
  }
}
function sourcesOf(a, env, scope) {
  return (a.body.sources ?? []).map((src) => {
    const [name] = Object.keys(src);
    const [type] = Object.keys(src[name]);
    const o = src[name][type];
    if (!['terms', 'date_histogram', 'histogram'].includes(type)) throw notModelled(`the composite source [${type}]`);
    if (o.missing_bucket) throw notModelled('missing_bucket in a composite aggregation');
    const read = reader({ type, body: {} }, env, scope, o.field);
    const step = type === 'date_histogram' ? interval(o, { value: () => [1, 1] }, []) : null;
    const place = type === 'terms' ? (v) => v : type === 'histogram' ? (v) => Math.floor(v / o.interval) * o.interval : (v) => (step.unit ? floorTo(v, step.unit, o.time_zone) : Math.floor(v / step.ms) * step.ms);
    return { name, desc: o.order === 'desc', format: o.format && ((v) => formatDate(v, o.format, o.time_zone)), parse: o.format && ((v) => parseDate(v, o.format, { zone: o.time_zone })), read: (s, u) => read(s, u).map(place) };
  });
}
function filterOf({ include, exclude }) {
  const test = (v) => {
    if (v === undefined) return null;
    if (Array.isArray(v)) {
      const set = new Set(v.map(String));
      return (k) => set.has(k);
    }
    if (typeof v !== 'string') throw notModelled('partitions in a terms aggregation');
    const re = new RegExp(`^(?:${v})$`);
    return (k) => re.test(k);
  };
  const [yes, no] = [test(include), test(exclude)];
  return (k) => (!yes || yes(k)) && !(no && no(k));
}

/** The order of a terms aggregation: [[what, 'asc' | 'desc'], …], with the key as the last word. */
function orderOf(a) {
  const list = a.body.order === undefined ? [['_count', 'desc']] : [].concat(a.body.order).flatMap((o) => Object.entries(o));
  return list.some(([k]) => k === '_key') ? list : [...list, ['_key', 'asc']];
}
function compareBuckets(a) {
  const order = orderOf(a);
  const value = (b, what) => {
    if (what === '_count') return b.count;
    if (what === '_key') return b.key;
    const [name, metric] = what.split('.');
    const sub = a.subs.find((s) => s.name === name);
    if (!sub) throw illegal(`Invalid aggregation order path [${what}]. The provided aggregation [${name}] either does not exist, or is a pipeline aggregation and cannot be used to sort the buckets.`);
    const made = finishOne(sub, b.subs[name]);
    const v = metric ? made[metric] : made.value ?? made.doc_count;
    if (v === undefined) throw illegal(`Invalid aggregation order path [${what}]. When ordering on a multi-value metrics aggregation a metric name must be specified.`);
    return v ?? -Infinity;
  };
  return (x, y) => {
    for (const [what, dir] of order) {
      const [p, q] = [value(x, what), value(y, what)];
      if (p !== q) return (p < q ? -1 : 1) * (dir === 'desc' ? -1 : 1);
    }
    return 0;
  };
}

/** Joins the parts of all shards. */
export function reduce(aggs, parts) {
  return Object.fromEntries(aggs.map((a) => [a.name, reduceOne(a, parts.map((p) => p[a.name]))]));
}
function reduceOne(a, parts) {
  const { type } = a;
  const field = parts.find((p) => p.field)?.field;
  if (parts[0].values) return { type, field, values: parts.flatMap((p) => p.values) };
  if (type === 'top_hits') return { type, hits: a.join(parts.map((p) => p.hits), a.body) };
  if (!parts[0].buckets) return { type, count: parts.reduce((n, p) => n + p.count, 0), subs: reduce(a.subs, parts.map((p) => p.subs)) };
  const keyOf = (b) => (Array.isArray(b.key) ? JSON.stringify(b.key) : b.key);
  const joined = new Map();
  parts.forEach((p, shard) => {
    for (const b of p.buckets) {
      const e = joined.get(keyOf(b)) ?? { ...b, count: 0, parts: [], from_: new Set() };
      e.count += b.count;
      e.parts.push(b.subs);
      e.from_.add(shard);
      joined.set(keyOf(b), e);
    }
  });
  let buckets = [...joined.values()].map(({ parts: p, from_, ...b }) => ({ ...b, subs: reduce(a.subs, p), error: parts.reduce((n, x, i) => n + (from_.has(i) ? 0 : Math.max(0, x.error ?? 0)), 0) }));
  const out = { type, field, sources: parts[0].sources };
  if (type === 'terms') {
    buckets.sort(compareBuckets(a));
    const min = Number(a.body.min_doc_count ?? 1);
    buckets = buckets.filter((b) => b.count >= min);
    const size = Number(a.body.size ?? 10);
    out.other = parts.reduce((n, p) => n + p.other, 0) + buckets.slice(size).reduce((n, b) => n + b.count, 0);
    out.error = parts.length === 1 ? 0 : parts.some((p) => p.error < 0) ? -1 : parts.reduce((n, p) => n + p.error, 0);
    buckets = buckets.slice(0, size);
  }
  return { ...out, buckets };
}

/** What the response shows. */
export const finish = (aggs, reduced) => Object.fromEntries(aggs.map((a) => [a.name, finishOne(a, reduced[a.name])]));
const empty = (aggs) => Object.fromEntries(aggs.map((a) => [a.name, METRICS.includes(a.type) ? { type: a.type, values: [], hits: { total: 0, list: [] } } : { type: a.type, count: 0, subs: empty(a.subs), buckets: [], other: 0, error: 0 }]));
function finishOne(a, r) {
  const { type, body } = a;
  const row = (b, extra) => ({ ...extra, doc_count: b.count, ...finish(a.subs, b.subs) });
  const date = r.field?.type === 'date';
  const asText = (v) => (date ? { value_as_string: formatDate(v, body.format ?? r.field.def.format, body.time_zone) } : r.field?.type === 'boolean' ? { value_as_string: v ? 'true' : 'false' } : {});
  switch (type) {
    case 'terms':
      return {
        doc_count_error_upper_bound: r.error,
        sum_other_doc_count: r.other,
        buckets: r.buckets.map((b) => {
          const text = date ? { key_as_string: formatDate(b.key, r.field.def.format) } : r.field?.type === 'boolean' ? { key_as_string: b.key ? 'true' : 'false' } : {};
          const { doc_count, ...rest } = row(b, { key: b.key, ...text });
          return { key: rest.key, ...text, doc_count, ...(body.show_term_doc_count_error ? { doc_count_error_upper_bound: b.error } : {}), ...rest };
        }),
      };
    case 'date_histogram':
    case 'histogram': {
      const isDate = type === 'date_histogram';
      const next = isDate ? (k) => (a.step.unit ? addUnits(k, a.step.unit, 1, body.time_zone) : k + a.step.ms) : (k) => Number((k + Number(body.interval)).toPrecision(15));
      const min = Number(body.min_doc_count ?? 0);
      let buckets = [...r.buckets].sort((x, y) => x.key - y.key);
      if (min === 0 && (buckets.length || body.extended_bounds)) {
        const known = new Map(buckets.map((b) => [b.key, b]));
        const bound = (v) => (v === undefined ? undefined : isDate ? floorTo(dateMath(v, { format: body.format, zone: body.time_zone }), a.step.unit ?? 'second', body.time_zone) : Math.floor(v / body.interval) * body.interval);
        const { min: lo, max: hi } = body.extended_bounds ?? {};
        const from = Math.min(...[buckets[0]?.key, bound(lo)].filter((v) => v !== undefined));
        const to = Math.max(...[buckets.at(-1)?.key, bound(hi)].filter((v) => v !== undefined));
        buckets = [];
        for (let k = from; k <= to; k = next(k)) {
          if (buckets.length > 65_536) throw illegal('Trying to create too many buckets. Must be less than or equal to: [65536] but was [65537]. This limit can be set by changing the [search.max_buckets] cluster level setting.');
          buckets.push(known.get(k) ?? { key: k, count: 0, subs: empty(a.subs) });
        }
      } else buckets = buckets.filter((b) => b.count >= min);
      if (body.order) buckets.sort(compareBuckets(a));
      const rows = buckets.map((b) => row(b, isDate ? { key_as_string: formatDate(b.key, body.format ?? r.field?.def.format, body.time_zone), key: b.key } : { key: b.key }));
      const name = (b) => (isDate ? b.key_as_string : Number.isInteger(b.key) ? b.key.toFixed(1) : String(b.key));
      return { buckets: body.keyed ? Object.fromEntries(rows.map((b) => [name(b), b])) : rows };
    }
    case 'range':
    case 'date_range': {
      const rows = r.buckets.map((b) => row(b, { key: b.key, ...(b.from === undefined ? {} : { from: b.from }), ...(b.text.from_as_string ? { from_as_string: b.text.from_as_string } : {}), ...(b.to === undefined ? {} : { to: b.to }), ...(b.text.to_as_string ? { to_as_string: b.text.to_as_string } : {}) }));
      return { buckets: body.keyed ? Object.fromEntries(rows.map(({ key, ...b }) => [key, b])) : rows };
    }
    case 'filters': {
      const rows = r.buckets.map((b) => [b.key, row(b)]);
      return { buckets: a.keyed ? Object.fromEntries(rows) : rows.map(([, b]) => b) };
    }
    case 'filter':
    case 'global':
    case 'missing':
    case 'nested':
    case 'reverse_nested':
      return row(r);
    case 'composite': {
      const before = (x, y) => {
        for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return (x[i] < y[i] ? -1 : 1) * (r.sources[i].desc ? -1 : 1);
        return 0;
      };
      const show = (key) => Object.fromEntries(r.sources.map((s, i) => [s.name, s.format ? s.format(key[i]) : key[i]]));
      const after = body.after && r.sources.map((s) => (s.parse ? s.parse(body.after[s.name]) : body.after[s.name]));
      const list = r.buckets.filter((b) => !after || before(b.key, after) > 0).sort((x, y) => before(x.key, y.key)).slice(0, Number(body.size ?? 10));
      return { ...(list.length ? { after_key: show(list.at(-1).key) } : {}), buckets: list.map((b) => row(b, { key: show(b.key) })) };
    }
    case 'top_hits':
      return { hits: a.show ? a.show(r.hits, body) : r.hits };
    case 'cardinality':
      return { value: new Set(r.values).size };
    case 'value_count':
      return { value: r.values.length };
    default: {
      const v = r.values;
      const sum = total(v);
      const min = v.length ? v.reduce((x, y) => Math.min(x, y)) : null;
      const max = v.length ? v.reduce((x, y) => Math.max(x, y)) : null;
      if (type === 'sum') return { value: sum, ...asText(sum) };
      if (type === 'avg') return v.length ? { value: sum / v.length, ...asText(sum / v.length) } : { value: null };
      if (type === 'min' || type === 'max') {
        const m = type === 'min' ? min : max;
        return m === null ? { value: null } : { value: m, ...asText(m) };
      }
      if (type === 'stats') return { count: v.length, min, max, avg: v.length ? sum / v.length : null, sum };
      const sorted = [...v].sort((x, y) => x - y);
      const at = (p) => {
        if (!sorted.length) return null;
        const i = (p / 100) * (sorted.length - 1);
        const low = Math.floor(i);
        return sorted[low] + (i - low) * ((sorted[low + 1] ?? sorted[low]) - sorted[low]);
      };
      const rows = (body.percents ?? [1, 5, 25, 50, 75, 95, 99]).map((p) => [Number(p).toFixed(1), at(Number(p))]);
      return { values: body.keyed === false ? rows.map(([key, value]) => ({ key: Number(key), value })) : Object.fromEntries(rows) };
    }
  }
}
/** Kahan's sum, as Elasticsearch adds floating point numbers. */
function total(values) {
  let sum = 0;
  let lost = 0;
  for (const v of values) {
    const y = v - lost;
    const t = sum + y;
    lost = t - sum - y;
    sum = t;
  }
  return sum;
}
