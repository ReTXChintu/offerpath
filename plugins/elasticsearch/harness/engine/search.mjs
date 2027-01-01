// The search phase: every shard finds and orders its own best hits, then the
// lists are merged, as a coordinating node does.
import { collect, finish, parseAggs, reduce } from './aggs.mjs';
import { explanation } from './bm25.mjs';
import { formatDate, parseDate } from './dates.mjs';
import { EsError, illegal, notModelled, parsing, shardFailure, xcontent } from './errors.mjs';
import { highlight } from './highlight.mjs';
import { convert, isNumber } from './mapping.mjs';
import { build, knnQuery, limitTo, parseQuery } from './query.mjs';
import { Reader } from './shard.mjs';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const KNOWN = ['query', 'from', 'size', 'sort', '_source', 'aggs', 'aggregations', 'highlight', 'post_filter', 'search_after', 'pit', 'track_total_hits', 'track_scores', 'min_score', 'explain', 'version', 'seq_no_primary_term', 'fields', 'knn', 'timeout', 'stats'];
const OTHERS = ['suggest', 'rescore', 'collapse', 'profile', 'script_fields', 'runtime_mappings', 'stored_fields', 'docvalue_fields', 'indices_boost', 'slice', 'terminate_after', 'ext', 'rank'];
const tokenOf = (v) => (Array.isArray(v) ? 'START_ARRAY' : isObject(v) ? 'START_OBJECT' : typeof v === 'string' ? 'VALUE_STRING' : typeof v === 'number' ? 'VALUE_NUMBER' : typeof v === 'boolean' ? 'VALUE_BOOLEAN' : 'VALUE_NULL');
const MAX_WINDOW = 10_000;
export const invalid = (...reasons) => new EsError(400, 'action_request_validation_exception', `Validation Failed: ${reasons.map((r, i) => `${i + 1}: ${r};`).join('')}`);

/** Checks a search request's shape before any index is looked at. */
export function parseSearch(body, loc) {
  for (const k of Object.keys(body)) {
    if (k === 'retriever') {
      if (body.retriever?.rrf) {
        const reason = 'current license is non-compliant for [Reciprocal Rank Fusion (RRF)]';
        throw new EsError(403, 'security_exception', reason, { 'license.expired.feature': 'Reciprocal Rank Fusion (RRF)' });
      }
      throw notModelled('retrievers', 'Use `query` and `knn`.');
    }
    if (OTHERS.includes(k)) throw notModelled(`[${k}] in a search`);
    if (!KNOWN.includes(k)) {
      const [line, col] = loc.value([k]);
      throw parsing(`Unknown key for a ${tokenOf(body[k])} in [${k}].`, { line, col });
    }
  }
  const { from = 0, size = 10 } = body;
  for (const v of [from, size]) if (!/^-?\d+$/.test(String(v))) throw new EsError(400, 'number_format_exception', `For input string: "${v}"`);
  if (from < 0) throw illegal(`[from] parameter cannot be negative but was [${from}]`);
  if (size < 0) throw illegal(`[size] parameter cannot be negative, found [${size}]`);
  if (body.search_after && from > 0) throw invalid('[from] parameter must be set to 0 when [search_after] is used');
  const aggKey = body.aggs ? 'aggs' : 'aggregations';
  const knn = [].concat(body.knn ?? []).map((k, i) => {
    const path = Array.isArray(body.knn) ? ['knn', i] : ['knn'];
    const [K, n] = [Number(k.k ?? size), Number(k.num_candidates ?? Math.max(size, 1) * 1.5)];
    if (n < K) throw illegal('[num_candidates] cannot be less than [k]');
    if (n > 10_000) throw illegal('[num_candidates] cannot exceed [10000]');
    return { ...k, k: K, n, filters: [].concat(k.filter ?? []).map((f, j) => parseQuery(f, loc, [...path, 'filter', j])) };
  });
  return {
    body,
    from: Number(from),
    size: Number(size),
    query: body.query === undefined ? null : parseQuery(body.query, loc),
    postFilter: body.post_filter && parseQuery(body.post_filter, loc, ['post_filter']),
    aggs: body[aggKey] ? parseAggs(body[aggKey], loc, [aggKey]) : null,
    sort: parseSort(body.sort, loc),
    knn,
  };
}
function parseSort(sort, loc) {
  if (sort === undefined) return null;
  return [].concat(sort).map((s, i) => {
    const [field, spec] = typeof s === 'string' ? [s, {}] : Object.entries(s)[0];
    const o = typeof spec === 'string' ? { order: spec } : spec;
    for (const k of Object.keys(o)) {
      if (['numeric_type', '_geo_distance'].includes(k)) throw notModelled(`[${k}] in a sort`);
      if (!['order', 'missing', 'mode', 'nested', 'unmapped_type', 'format'].includes(k)) throw parsing(`[field_sort] unknown field [${k}]`);
    }
    if (o.order !== undefined && !['asc', 'desc'].includes(String(o.order).toLowerCase()))
      throw xcontent(`[${loc.value(typeof spec === 'string' ? ['sort', i, field] : ['sort', i, field, 'order']).join(':')}] [field_sort] failed to parse field [order]`, { caused_by: { type: 'illegal_argument_exception', reason: `No enum constant org.elasticsearch.search.sort.SortOrder.${String(o.order).toUpperCase()}` } });
    if (field === '_script' || field === '_geo_distance') throw notModelled(`sorting by ${field}`);
    const nested = o.nested && { ...o.nested, query: o.nested.filter && parseQuery(o.nested.filter, loc, ['sort', i, field, 'nested', 'filter']) };
    return { field, desc: (o.order ?? (field === '_score' ? 'desc' : 'asc')).toLowerCase() === 'desc', o, nested };
  });
}

/** `_source` filtering: true, false, "a", ["a", "b.*"] or { includes, excludes }. */
export function pickSource(source, spec) {
  if (spec === undefined || spec === true || spec === 'true') return source;
  if (spec === false || spec === 'false') return undefined;
  const o = isObject(spec) ? spec : { includes: spec };
  const list = (v) => [].concat(v ?? []).flatMap((x) => String(x).split(','));
  const [yes, no] = [list(o.includes ?? o.include), list(o.excludes ?? o.exclude)];
  const test = (p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}(\\..*)?$`);
  const [includes, excludes] = [yes.map(test), no.map(test)];
  const walk = (v, path) => {
    if (Array.isArray(v)) {
      const kept = v.map((x) => walk(x, path)).filter((x) => x !== undefined);
      return kept.length || (!v.length && (!yes.length || includes.some((r) => r.test(path)))) ? kept : undefined;
    }
    if (!isObject(v)) return !yes.length || includes.some((r) => r.test(path)) ? v : undefined;
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      const p = path ? `${path}.${k}` : k;
      if (excludes.some((r) => r.test(p))) continue;
      const made = walk(x, p);
      if (made !== undefined && !(isObject(made) && !Object.keys(made).length && isObject(x) && Object.keys(x).length)) out[k] = made;
      else if (isObject(x) && !Object.keys(x).length && (!yes.length || includes.some((r) => r.test(p)))) out[k] = x;
    }
    return out;
  };
  return walk(source, '');
}
/** All values at a dotted path of a source. */
export function valuesAt(source, path) {
  const walk = (v, parts) => {
    if (Array.isArray(v)) return v.flatMap((x) => walk(x, parts));
    if (!parts.length) return v === null || v === undefined ? [] : [v];
    if (!isObject(v)) return [];
    return parts.flatMap((_, i) => {
      const key = parts.slice(0, i + 1).join('.');
      return Object.hasOwn(v, key) ? walk(v[key], parts.slice(i + 1)) : [];
    });
  };
  return walk(source, path.split('.'));
}

const LIMITS = { integer: [2147483647, -2147483648], short: [2147483647, -2147483648], byte: [2147483647, -2147483648], long: [2 ** 63, -(2 ** 63)], date: [2 ** 63, -(2 ** 63)], boolean: [2 ** 63, -(2 ** 63)] };
/** How one sort key reads a hit on one index: { value(shard, s, u, score), show(value), read(search_after value) }. */
function sorter(spec, index) {
  const { field, desc, o, nested } = spec;
  if (field === '_score') return { value: (sh, s, u, score) => score, show: (v) => v, read: Number };
  if (field === '_doc' || field === '_shard_doc') return { value: (sh, s, u) => sh.at * 2 ** 32 + sh.base[s] + u, show: (v) => v, read: Number };
  const f = index.fields.get(field);
  const type = f?.type ?? o.unmapped_type;
  if (!type) throw new EsError(400, 'query_shard_exception', `No mapping found for [${field}] in order to sort on`, { index_uuid: index.uuid, index: index.name });
  if (type === 'text')
    throw illegal(`Fielddata is disabled on [${field}] in [${index.name}]. Text fields are not optimised for operations that require per-document field data like aggregations and sorting, so these operations are disabled by default. Please use a keyword field instead. Alternatively, set fielddata=true on [${field}] in order to load field data by uninverting the inverted index. Note that this can use significant memory.`);
  if (['object', 'nested', 'dense_vector', 'join'].includes(type)) throw illegal(`sorting on [${field}] of type [${type}] is not supported`);
  const words = type === 'keyword';
  const first = o.missing === '_first';
  const custom = o.missing !== undefined && !['_first', '_last'].includes(o.missing) ? (f ? convert(f, o.missing) : o.missing) : undefined;
  const top = first === desc; // a missing value sorts as the highest one, or as the lowest
  const none = words ? null : (LIMITS[type] ?? [Infinity, -Infinity])[top ? 0 : 1];
  const mode = o.mode ?? (desc ? 'max' : 'min');
  const path = f?.nested ?? '';
  if (path && nested?.path !== path) throw new EsError(400, 'query_shard_exception', `it is mandatory to set the [nested] context on the nested sort field: [${field}].`, { index_uuid: index.uuid, index: index.name });
  const filter = nested?.query && build(nested.query, index, { scope: path });
  return {
    words,
    nullsHigh: first ? desc : !desc,
    value(sh, s, u) {
      let units = [u];
      if (path) {
        const ok = filter?.run(sh.reader, s);
        units = sh.reader.scope(s, path).units.flatMap((x, i) => (x.doc === u && (!ok || ok.has(i)) ? [i] : []));
      }
      const list = units.flatMap((i) => sh.reader.scope(s, path).units[i].fields.get(field)?.values ?? []);
      if (!list.length) return custom === undefined ? none : words ? String(custom) : Number(custom);
      if (words) return list.reduce((a, b) => ((mode === 'max') === a > b ? a : b));
      const n = list.map(Number);
      if (mode === 'max' || mode === 'min') return n.reduce((a, b) => Math[mode](a, b));
      const sum = n.reduce((a, b) => a + b, 0);
      if (mode === 'sum') return sum;
      if (mode === 'avg') return sum / n.length;
      throw notModelled(`the sort mode [${mode}]`);
    },
    show: (v) => (type === 'date' && o.format && Math.abs(v) < 2 ** 62 ? formatDate(v, o.format) : v === Infinity ? 'Infinity' : v === -Infinity ? '-Infinity' : v),
    read(v) {
      if (v === null) return null;
      if (words) return String(v);
      if (v === 'Infinity' || v === '-Infinity') return Number(v);
      if (type === 'date' && typeof v === 'string') {
        const ms = parseDate(v, o.format ?? f?.def.format);
        if (ms === undefined) throw illegal(`Failed to parse search_after value for field [${field}].`, { caused_by: { type: 'illegal_argument_exception', reason: `failed to parse date field [${v}]` } });
        return ms;
      }
      const n = type === 'boolean' ? Number(v === true || v === 'true' || Number(v)) : Number(v);
      if (Number.isNaN(n)) throw illegal(`Failed to parse search_after value for field [${field}].`, { caused_by: { type: 'number_format_exception', reason: `For input string: "${v}"` } });
      return n;
    },
  };
}
const compareBy = (sorts) => (a, b) => {
  for (let i = 0; i < sorts.length; i++) {
    const [x, y] = [a[i], b[i]];
    if (x === y) continue;
    if (x === null || y === null) return (x === null) === sorts[i].nullsHigh ? (sorts[i].desc ? -1 : 1) : sorts[i].desc ? 1 : -1;
    return (x < y ? -1 : 1) * (sorts[i].desc ? -1 : 1);
  }
  return 0;
};

/**
 * Runs a parsed search over `targets`: [{ index, shards: [{ number, searcher }], filter }].
 * Gives the response without `took`.
 */
export function runSearch(request, targets, { dfs = false, pitId, node = 'lab-node-1' } = {}) {
  const { body, from, size, query, postFilter, aggs } = request;
  const name = targets[0]?.index.name;
  try {
    return search();
  } catch (e) {
    if (e instanceof EsError && e.type !== 'not_in_this_lab' && e.type !== 'action_request_validation_exception') throw shardFailure(e, name, request.knn.length ? 'dfs' : 'query');
    throw e;
  }

  function search() {
    if (from + size > MAX_WINDOW && !(body.search_after && size <= MAX_WINDOW))
      throw illegal(`Result window is too large, from + size must be less than or equal to: [${MAX_WINDOW}] but was [${from + size}]. See the scroll api for a more efficient way to request large data sets. This limit can be set by changing the [index.max_result_window] index level setting.`);
    if (body.search_after && !request.sort?.length) throw illegal('Sort must contain at least one field.');
    const sort = request.sort?.length ? [...request.sort] : null;
    // With a point in time, a tie breaker is added to a sort, unless search_after comes without a value for it.
    if (pitId && sort && !sort.some((s) => s.field === '_shard_doc') && body.search_after?.length !== sort.length) sort.push({ field: '_shard_doc', desc: false, o: {} });
    const byScoreOnly = !sort || (sort.length === 1 && sort[0].field === '_score' && sort[0].desc && !request.sort);

    // Every shard with its reader and the query made for its index.
    let at = 0;
    const shards = targets.flatMap(({ index, shards: list, filter }) => {
      const names = [];
      const inner = [];
      const q = query ? build(query, index, { names, inner }) : request.knn.length ? null : build({ kind: 'match_all', body: {} }, index);
      const only = filter && build(filter, index);
      const post = postFilter && build(postFilter, index);
      const near = request.knn.map((k) => ({ k: k.k, n: k.n, query: knnQuery(k, index, '', { shardError: (r) => new EsError(400, 'query_shard_exception', r, { index_uuid: index.uuid, index: index.name }), failed: (c) => new EsError(400, 'query_shard_exception', `failed to create query: ${c.reason}`, { index_uuid: index.uuid, index: index.name, caused_by: c }), filters: k.filters.map((f) => build(f, index)), boost: Number(k.boost ?? 1) }) }));
      const sorts = sort?.map((s) => sorter(s, index));
      const readers = list.map((s) => new Reader(s.searcher, s.number));
      if (dfs) for (const r of readers) r.others = readers;
      return readers.map((r) => {
        let n = 0;
        const base = r.searcher.segments.map((seg) => (n += seg.docs.length) - seg.docs.length);
        return { at: at++, index, reader: r, base, q, only, post, near, sorts, names, inner };
      });
    });
    const compare = sort && compareBy(sort.map((s, i) => ({ desc: s.desc, nullsHigh: shards[0]?.sorts[i].nullsHigh })));

    // The nearest neighbours of all shards first: the best k overall count.
    const nearest = request.knn.map((k, i) =>
      shards
        .flatMap((sh) => {
          const best = limitTo(sh.near[i].query, sh.reader, k.n);
          return sh.reader.searcher.segments.flatMap((_, s) => [...best.run(sh.reader, s)].map(([u, v]) => ({ sh, s, u, v })));
        })
        .sort((a, b) => b.v - a.v || a.sh.at - b.sh.at || a.sh.base[a.s] + a.u - (b.sh.base[b.s] + b.u))
        .slice(0, k.k));

    const after = body.search_after;
    if (after) {
      if (after.length !== sort.length) throw illegal(`search_after has ${after.length} value(s) but sort has ${sort.length}.`);
    }
    let total = 0;
    const found = [];
    const parts = [];
    for (const sh of shards) {
      const all = [];
      const from_ = after && sh.sorts.map((s, i) => s.read(after[i]));
      sh.reader.searcher.segments.forEach((_, s) => {
        const live = sh.reader.searcher.live[s];
        const scores = sh.q ? sh.q.run(sh.reader, s) : new Map();
        for (const list of nearest) for (const x of list) if (x.sh === sh && x.s === s) scores.set(x.u, Math.fround((scores.get(x.u) ?? 0) + x.v));
        const allowed = sh.only?.run(sh.reader, s);
        for (const [u, score] of [...scores].sort((a, b) => a[0] - b[0])) {
          if (!live.has(u) || (allowed && !allowed.has(u))) continue;
          if (body.min_score !== undefined && score < Number(body.min_score)) continue;
          all.push([s, u, score]);
        }
      });
      if (aggs) {
        const env = {
          index: sh.index,
          reader: sh.reader,
          live: () => sh.reader.searcher.live.flatMap((set, s) => [...set].map((u) => [s, u])),
          hits: (docs, o, scope) => ({ sh, docs, o, scope, scores: new Map(all.map(([s, u, v]) => [`${s}/${u}`, v])) }),
        };
        parts.push(collect(bind(aggs), env, all));
      }
      const posts = new Map();
      for (const [s, u, score] of all) {
        if (sh.post && !(posts.get(s) ?? posts.set(s, sh.post.run(sh.reader, s)).get(s)).has(u)) continue;
        total++;
        const keys = sh.sorts?.map((x) => x.value(sh, s, u, score));
        if (from_ && compare(keys, from_) <= 0) continue;
        found.push({ sh, s, u, score, keys });
      }
    }
    found.sort((a, b) => (compare ? compare(a.keys, b.keys) : b.score - a.score) || a.sh.at - b.sh.at || a.sh.base[a.s] + a.u - (b.sh.base[b.s] + b.u));
    const page = size ? found.slice(from, from + size) : [];
    const track = body.track_total_hits ?? MAX_WINDOW;
    const limit = track === true || track === 'true' ? Infinity : track === false || track === 'false' ? 0 : Number(track);
    const scored = byScoreOnly || body.track_scores === true || (!sort && !request.sort);
    const wantScore = scored || sort?.some((s) => s.field === '_score');
    const max = size && scored && found.length ? found.reduce((m, h) => Math.max(m, h.score), 0) : null;
    const n = shards.length;
    const made = {
      ...(pitId ? { pit_id: pitId } : {}),
      timed_out: false,
      _shards: { total: n, successful: n, skipped: 0, failed: 0 },
      hits: {
        ...(limit ? { total: total > limit ? { value: limit, relation: 'gte' } : { value: total, relation: 'eq' } } : {}),
        max_score: max,
        hits: page.map((h) => ({ ...showHit(h, body, wantScore), ...(h.keys ? { sort: h.keys.map((v, i) => h.sh.sorts[i].show(v)) } : {}) })),
      },
    };
    if (aggs) {
      const bound = bind(aggs);
      made.aggregations = finish(bound, reduce(bound, parts.length ? parts : [collect(bound, emptyEnv(targets), [])]));
    }
    return made;
  }

  function emptyEnv(list) {
    const reader = new Reader({ segments: [], live: [] }, 0);
    return { index: list[0]?.index ?? { name: '', fields: new Map() }, reader, live: () => [], hits: () => ({ docs: [] }) };
  }
  /** top_hits needs the search's own way to show a hit. */
  function bind(list) {
    return list.map((a) => (a.type === 'top_hits' ? { ...a, join: (p) => p, show: topHits } : { ...a, subs: bind(a.subs) }));
  }
  function topHits(lists, o) {
    if (!Array.isArray(lists)) return { total: { value: 0, relation: 'eq' }, max_score: null, hits: [] };
    const sort = parseSort(o.sort, { value: () => [1, 1], key: () => [1, 1] });
    const rows = lists.filter((x) => x.sh).flatMap(({ sh, docs, scope, scores }) => {
      const sorts = sort?.map((x) => sorter(x, sh.index));
      return docs.map(([s, u]) => {
        const doc = scope ? sh.reader.scope(s, scope).units[u].doc : u;
        const score = scores.get(`${s}/${doc}`) ?? 1;
        return { sh, s, u: doc, unit: u, scope, score, sorts, keys: sorts?.map((x) => x.value(sh, s, doc, score)) };
      });
    });
    const compare = sort && compareBy(sort.map((x, i) => ({ desc: x.desc, nullsHigh: rows[0]?.sorts[i].nullsHigh })));
    rows.sort((a, b) => (compare ? compare(a.keys, b.keys) : b.score - a.score) || a.sh.at - b.sh.at || a.sh.base[a.s] + a.u - (b.sh.base[b.s] + b.u));
    const start = Number(o.from ?? 0);
    return {
      total: { value: rows.length, relation: 'eq' },
      max_score: sort || !rows.length ? null : Math.max(...rows.map((r) => r.score)),
      hits: rows.slice(start, start + Number(o.size ?? 3)).map((h) => ({ ...(h.scope ? nestedHit(h, o) : showHit(h, o, !sort)), ...(h.keys ? { sort: h.keys.map((v, i) => h.sorts[i].show(v)) } : {}) })),
    };
  }
  function nestedHit({ sh, s, unit, scope, score }, o) {
    const x = sh.reader.scope(s, scope).units[unit];
    const source = pickSource(x.source, o._source);
    return { _index: sh.index.name, _id: sh.reader.searcher.segments[s].docs[x.doc].id, _nested: { field: scope, offset: x.offset }, _score: o.sort ? null : score, ...(source === undefined ? {} : { _source: source }) };
  }

  function showHit({ sh, s, u, score }, o, wantScore) {
    const doc = sh.reader.searcher.segments[s].docs[u];
    const { index } = sh;
    const source = pickSource(doc.source, o._source);
    const lit = o.highlight && highlight(o.highlight, query, index, (f) => valuesAt(doc.source, f).map(String));
    const matched = sh.names.filter((x) => x.query.run(sh.reader, s).has(u)).map((x) => x.name).sort();
    const inner = Object.fromEntries(sh.inner.map(({ name: as, path, query: q, body: b }) => {
      const rows = [...q.run(sh.reader, s)].filter(([i]) => sh.reader.scope(s, path).units[i].doc === u).sort((a, b2) => b2[1] - a[1] || a[0] - b2[0]);
      return [as, { hits: { total: { value: rows.length, relation: 'eq' }, max_score: rows.length ? rows[0][1] : null, hits: rows.slice(Number(b.from ?? 0), Number(b.from ?? 0) + Number(b.size ?? 3)).map(([i, v]) => nestedHit({ sh, s, unit: i, scope: path, score: v }, { _source: b._source })) } }];
    }));
    return {
      ...(o.explain ? { _shard: `[${index.name}][${sh.reader.shard}]`, _node: node } : {}),
      _index: index.name,
      _id: doc.id,
      ...(o.version ? { _version: doc.version } : {}),
      ...(o.seq_no_primary_term ? { _seq_no: doc.seqNo, _primary_term: 1 } : {}),
      _score: wantScore ? score : null,
      ...(doc.routing === undefined ? {} : { _routing: doc.routing }),
      ...(doc.ignored.length ? { _ignored: doc.ignored } : {}),
      ...(source === undefined ? {} : { _source: source }),
      ...(o.fields ? { fields: showFields(o.fields, doc, index) } : {}),
      ...(lit ? { highlight: lit } : {}),
      ...(matched.length ? { matched_queries: matched } : {}),
      ...(sh.inner.length ? { inner_hits: inner } : {}),
      ...(o.explain ? { _explanation: explainHit(sh, s, u, score) } : {}),
    };
  }
  function explainHit(sh, s, u, score) {
    const parts = [sh.q?.explain(sh.reader, s, u), ...sh.near.map((n) => limitTo(n.query, sh.reader, n.n).explain(sh.reader, s, u))].filter(Boolean);
    return parts.length === 1 ? parts[0] : explanation(score, 'sum of:', parts);
  }
  function showFields(list, doc, index) {
    const out = {};
    for (const spec of list) {
      const { field, format } = typeof spec === 'string' ? { field: spec } : spec;
      const names = field.includes('*') ? [...index.fields.keys()].filter((k) => new RegExp(`^${field.replaceAll('.', '\\.').replaceAll('*', '.*')}$`).test(k)) : [field];
      for (const k of names) {
        const f = index.fields.get(k);
        if (!f || ['object', 'nested'].includes(f.type)) continue;
        const values = valuesAt(doc.source, f.parent ?? k).map((v) => (f.type === 'date' ? formatDate(convert(f, v), format ?? f.def.format) : isNumber(f.type) || f.type === 'boolean' ? convert(f, v) : v));
        if (values.length) out[k] = values;
      }
    }
    return out;
  }
}
