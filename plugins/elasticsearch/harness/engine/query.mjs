// The query language. parseQuery() checks a query's JSON the way Elasticsearch
// does before it looks at an index; build() then makes it runnable for one
// index, with its mapping. A runnable query has
//   run(reader, segment)            → Map(unit → score)
//   explain(reader, segment, unit)  → a tree { value, description, details }
//   text                            what explain calls it
// and works on one scope: the documents (''), or the objects of a nested field.
import { explainIdf, explainScore, explanation, scorer, storedLength } from './bm25.mjs';
import { DEFAULT_FORMAT, dateMath, duration } from './dates.mjs';
import { EsError, illegal, notModelled, parsing, xcontent } from './errors.mjs';
import { convert, isNumber } from './mapping.mjs';

const f32 = Math.fround;
const MAX = 3.4028234663852886e38;
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const listOf = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

// ---------------------------------------------------------------- parsing

const OTHER_QUERIES = ['boosting', 'distance_feature', 'geo_bounding_box', 'geo_distance', 'geo_grid', 'geo_polygon', 'geo_shape', 'intervals', 'more_like_this', 'parent_id', 'percolate', 'pinned', 'query_string', 'rank_feature', 'regexp', 'rule', 'script', 'script_score', 'semantic', 'shape', 'simple_query_string', 'span_containing', 'span_first', 'span_multi', 'span_near', 'span_not', 'span_or', 'span_term', 'span_within', 'sparse_vector', 'terms_set', 'text_expansion', 'weighted_tokens', 'wrapper'];
const at = (loc, path, part = 'value') => {
  const [line, col] = loc[part](path);
  return { line, col };
};
/** The place just behind a value. */
const after = (loc, path) => {
  const { line, col } = at(loc, path, 'end');
  return { line, col: col + 1 };
};
const ALWAYS = ['boost', '_name'];
const MATCH = ['query', 'operator', 'minimum_should_match', 'fuzziness', 'prefix_length', 'max_expansions', 'fuzzy_transpositions', 'zero_terms_query', 'analyzer', 'lenient', 'auto_generate_synonyms_phrase_query'];
/** Queries of the form { field: value } or { field: { [main]: value, …options } }. */
const BY_FIELD = {
  match: ['query', MATCH, ['fuzzy_rewrite', 'cutoff_frequency']],
  match_phrase: ['query', ['query', 'slop', 'analyzer', 'zero_terms_query'], []],
  match_phrase_prefix: ['query', ['query', 'slop', 'analyzer', 'max_expansions', 'zero_terms_query'], []],
  match_bool_prefix: ['query', MATCH, ['fuzzy_rewrite']],
  term: ['value', ['value', 'case_insensitive'], []],
  prefix: ['value', ['value', 'case_insensitive'], ['rewrite']],
  wildcard: ['value', ['value', 'wildcard', 'case_insensitive'], ['rewrite']],
  fuzzy: ['value', ['value', 'fuzziness', 'prefix_length', 'max_expansions', 'transpositions'], ['rewrite']],
  range: [null, ['gte', 'gt', 'lte', 'lt', 'format', 'time_zone'], ['relation']],
};
const WHOLE = {
  match_all: [[], []],
  match_none: [[], []],
  ids: [['values'], []],
  exists: [['field'], []],
  bool: [['must', 'filter', 'should', 'must_not', 'minimum_should_match'], []],
  constant_score: [['filter'], []],
  dis_max: [['queries', 'tie_breaker'], []],
  multi_match: [['query', 'fields', 'type', 'operator', 'tie_breaker', 'minimum_should_match', 'fuzziness', 'prefix_length', 'max_expansions', 'fuzzy_transpositions', 'analyzer', 'lenient', 'zero_terms_query', 'slop', 'auto_generate_synonyms_phrase_query'], ['fuzzy_rewrite']],
  combined_fields: [['query', 'fields', 'operator', 'minimum_should_match', 'zero_terms_query', 'auto_generate_synonyms_phrase_query'], []],
  function_score: [['query', 'functions', 'score_mode', 'boost_mode', 'max_boost', 'min_score', 'weight', 'field_value_factor', 'gauss', 'exp', 'linear', 'random_score', 'script_score'], []],
  nested: [['path', 'query', 'score_mode', 'ignore_unmapped', 'inner_hits'], []],
  has_child: [['type', 'query', 'score_mode', 'min_children', 'max_children', 'ignore_unmapped'], ['inner_hits']],
  has_parent: [['parent_type', 'query', 'score', 'ignore_unmapped'], ['inner_hits']],
  knn: [['field', 'query_vector', 'k', 'num_candidates', 'filter', 'similarity'], ['query_vector_builder', 'rescore_vector', 'visit_percentage']],
};
export const QUERIES = [...Object.keys(WHOLE), ...Object.keys(BY_FIELD), 'terms'].sort();

function options(name, body, [known, others], loc, path, style = 'x') {
  for (const k of Object.keys(body)) {
    if (known.includes(k) || ALWAYS.includes(k)) continue;
    if (others.includes(k)) throw notModelled(`the option [${k}] of the ${name} query`);
    if (style === 'x') throw xcontent(`[${loc.key([...path, k]).join(':')}] [${name}] unknown field [${k}]`);
    throw parsing(`[${name}] query does not support [${k}]`, at(loc, [...path, k]));
  }
}

/** Checks a query's shape. Gives `{ kind, field?, body, …children }`. */
export function parseQuery(json, loc, path = ['query']) {
  if (!isObject(json)) throw parsing(`[_na] query malformed, must start with start_object`, at(loc, path));
  const names = Object.keys(json);
  if (!names.length) throw illegal(`query malformed, empty clause found at [${loc.end(path).join(':')}]`);
  const [kind] = names;
  const body = json[kind];
  const here = [...path, kind];
  if (OTHER_QUERIES.includes(kind)) throw notModelled(`the [${kind}] query`, `It has ${QUERIES.join(', ')}.`);
  if (!QUERIES.includes(kind)) {
    const [l, c] = loc.value(here);
    throw parsing(`unknown query [${kind}]`, { line: l, col: c, caused_by: { type: 'named_object_not_found_exception', reason: `[${l}:${c}] unknown field [${kind}]` } });
  }
  if (!isObject(body)) throw parsing(`[${kind}] query malformed, no start_object after query name`, at(loc, here));
  if (names.length > 1) throw parsing(`[${kind}] malformed query, expected [END_OBJECT] but found [FIELD_NAME]`, at(loc, [...path, names[1]], 'key'));
  const child = (key, value = body[key], p = [...here, key]) => parseQuery(value, loc, p);
  const children = (key) => (Array.isArray(body[key]) ? body[key].map((v, i) => child(key, v, [...here, key, i])) : body[key] === undefined ? [] : [child(key)]);
  /** What goes wrong inside a clause of a bool is reported as the bool's own problem, with the reason underneath. */
  const clauses = (key) => {
    if (body[key] !== undefined && typeof body[key] !== 'object') throw xcontent(`[${loc.value([...here, key]).join(':')}] [bool] ${key} doesn't support values of type: VALUE_${typeof body[key] === 'number' ? 'NUMBER' : typeof body[key] === 'boolean' ? 'BOOLEAN' : 'STRING'}`);
    try {
      return children(key);
    } catch (e) {
      if (!(e instanceof EsError) || e.type === 'not_in_this_lab') throw e;
      const spot = e.extra.line ? `${e.extra.line}:${e.extra.col}` : (/\[(\d+:\d+)\]/.exec(e.message)?.[1] ?? loc.value([...here, key]).join(':'));
      const { root_cause, ...inner } = e.cause();
      const { caused_by: _, ...root } = inner;
      const plain = ['illegal_argument_exception', 'number_format_exception'].includes(e.type);
      throw xcontent(`[${spot}] [bool] failed to parse field [${key}]`, { ...(plain ? {} : { root_cause: root_cause ?? [root] }), caused_by: inner });
    }
  };

  if (kind === 'terms') {
    const fields = Object.keys(body).filter((k) => !ALWAYS.includes(k));
    if (fields.length > 1) throw parsing(`[terms] query does not support multiple fields`, at(loc, [...here, fields[1]]));
    if (!fields.length) throw parsing('[terms] query requires a field name, followed by array of terms or a document lookup specification', at(loc, here));
    if (isObject(body[fields[0]])) throw notModelled('terms lookup', 'Give the terms as an array.');
    if (!Array.isArray(body[fields[0]])) throw parsing('[terms] query does not support [' + fields[0] + ']', at(loc, [...here, fields[0]]));
    return { kind, field: fields[0], values: body[fields[0]], body };
  }
  if (BY_FIELD[kind]) {
    const [main, known, others] = BY_FIELD[kind];
    const fields = Object.keys(body).filter((k) => !ALWAYS.includes(k) || isObject(body[k]));
    if (!fields.length) throw kind === 'match' || kind.startsWith('match_') ? parsing('No text specified for text query', at(loc, here, 'end')) : illegal('field name is null or empty');
    if (fields.length > 1) throw parsing(`[${kind}] query doesn't support multiple fields, found [${fields[0]}] and [${fields[1]}]`, at(loc, [...here, fields[1]]));
    const [field] = fields;
    let o = body[field];
    const inside = [...here, field];
    if (Array.isArray(o)) {
      if (kind === 'term') throw parsing('[term] query does not support array of values', at(loc, inside));
      if (kind.startsWith('match')) throw illegal(`Expected text at ${loc.value(inside).join(':')} but found START_ARRAY`);
      throw parsing(`[${kind}] unknown token [START_ARRAY] after [${field}]`, at(loc, inside));
    }
    if (!isObject(o)) {
      if (!main) throw parsing(`[${kind}] query malformed, no start_object after query name`, at(loc, inside));
      o = { [main]: o };
    }
    options(kind, o, [known, others], loc, inside, 'query');
    const value = main && (o[main] ?? o.wildcard);
    if (main && (value === undefined || value === null)) throw kind.startsWith('match') ? parsing('No text specified for text query', after(loc, inside)) : illegal('value cannot be null');
    if (main && typeof value === 'object') throw parsing(`[${kind}] unknown token [${Array.isArray(value) ? 'START_ARRAY' : 'START_OBJECT'}] after [${main}]`, at(loc, [...inside, main]));
    checkOptions(kind, o);
    return { kind, field, value, body: o };
  }
  options(kind, body, WHOLE[kind], loc, here);
  const node = { kind, body };
  if (kind === 'bool') for (const k of ['must', 'filter', 'should', 'must_not']) node[k] = clauses(k);
  if (kind === 'constant_score') {
    if (!body.filter) throw parsing('[constant_score] requires a \'filter\' element', at(loc, here));
    node.filter = child('filter');
  }
  if (kind === 'dis_max') {
    node.queries = children('queries');
    if (!node.queries.length) throw parsing(`[dis_max] requires 'queries' field with at least one clause`, at(loc, here));
  }
  if (kind === 'multi_match') {
    if (body.query === undefined) throw parsing('No text specified for multi_match query', at(loc, here));
    const types = ['best_fields', 'most_fields', 'cross_fields', 'phrase', 'phrase_prefix', 'bool_prefix'];
    if (body.type && !types.includes(body.type)) throw new EsError(400, 'parse_exception', `failed to parse [multi_match] query type [${body.type}]. unknown type.`);
    if (!body.fields?.length) throw notModelled('multi_match on all fields', 'Name the `fields`.');
    checkOptions(kind, body);
  }
  if (kind === 'combined_fields') {
    if (body.query === undefined) throw parsing('[combined_fields] requires a query value', at(loc, here));
    if (!body.fields?.length) throw parsing('[combined_fields] requires fields list', at(loc, here));
    checkOptions(kind, body);
  }
  if (kind === 'exists' && !body.field) throw parsing('[exists] must be provided with a [field]', at(loc, here, 'end'));
  if (kind === 'ids' && !Array.isArray(body.values)) throw illegal('Required [values]');
  if (kind === 'nested') {
    for (const k of ['path', 'query']) if (body[k] === undefined) throw illegal(`[nested] requires '${k}' field`);
    node.query = child('query');
    checkMode(kind, body.score_mode);
  }
  if (kind === 'has_child' || kind === 'has_parent') {
    const type = kind === 'has_child' ? 'type' : 'parent_type';
    for (const k of [type, 'query']) if (body[k] === undefined) throw illegal(`[${kind}] requires '${k}' field`);
    node.query = child('query');
    checkMode(kind, body.score_mode);
  }
  if (kind === 'function_score') {
    node.query = body.query === undefined ? { kind: 'match_all', body: {} } : child('query');
    node.functions = functions(body, loc, here);
  }
  if (kind === 'knn') node.filter = children('filter');
  return node;
}

function checkMode(kind, mode) {
  if (mode !== undefined && !['none', 'avg', 'max', 'min', 'sum'].includes(mode)) throw illegal(`[${kind}] query does not support [${mode}] for [score_mode]`);
}
function checkOptions(kind, o) {
  if (o.operator !== undefined && !['and', 'or'].includes(String(o.operator).toLowerCase())) throw illegal(`operator needs to be either AND or OR, but not [${o.operator}]`);
  if (o.zero_terms_query !== undefined && !['none', 'all'].includes(String(o.zero_terms_query).toLowerCase())) throw parsing(`Unsupported zero_terms_query value [${o.zero_terms_query}]`);
  if (o.fuzziness !== undefined && !/^(AUTO(:\d+,\d+)?|[012](\.0)?)$/i.test(String(o.fuzziness))) throw illegal(/^\d/.test(o.fuzziness) ? `Valid edit distances are [0, 1, 2] but was [${o.fuzziness}]` : `failed to parse [${o.fuzziness}] as a "auto:int,int"`);
  if (o.fuzziness !== undefined && ['phrase', 'phrase_prefix', 'cross_fields'].includes(o.type)) throw parsing(`Fuzziness not allowed for type [${o.type}]`);
}

const DECAYS = ['gauss', 'exp', 'linear'];
const FUNCTIONS = ['weight', 'field_value_factor', 'random_score', 'script_score', ...DECAYS];
function functions(body, loc, path) {
  const single = FUNCTIONS.filter((k) => body[k] !== undefined);
  if (body.functions && single.length) throw parsing(`failed to parse [function_score] query. already found [functions] array, now encountering [${single[0]}].`, at(loc, [...path, single[0]]));
  const one = (o, p) => {
    for (const k of Object.keys(o)) if (k !== 'filter' && !FUNCTIONS.includes(k)) throw parsing(`failed to parse [function_score] query. field [${k}] is not supported`, at(loc, [...p, k]));
    const kinds = FUNCTIONS.filter((k) => k !== 'weight' && o[k] !== undefined);
    if (kinds.length > 1) throw parsing(`failed to parse function_score functions. already found [${kinds[0]}], now encountering [${kinds[1]}].`, at(loc, [...p, kinds[1]]));
    const [kind] = kinds;
    if (!kind && o.weight === undefined) throw parsing('an entry in functions list is missing a function.', at(loc, p));
    if (kind === 'random_score' || kind === 'script_score') throw notModelled(`the ${kind} function`);
    const def = kind ? o[kind] : undefined;
    if (kind === 'field_value_factor' && def.modifier !== undefined && !Object.hasOwn(MODIFIERS, String(def.modifier).toLowerCase()))
      throw illegal(`No enum constant org.elasticsearch.common.lucene.search.function.FieldValueFactorFunction.Modifier.${String(def.modifier).toUpperCase()}`);
    if (kind === 'field_value_factor' && !def.field) throw parsing(`[field_value_factor] required field 'field' missing`, at(loc, p));
    return { kind, def, weight: o.weight, filter: o.filter && parseQuery(o.filter, loc, [...p, 'filter']) };
  };
  if (body.functions) return body.functions.map((o, i) => one(o, [...path, 'functions', i]));
  return single.length ? [one(Object.fromEntries(single.map((k) => [k, body[k]])), path)] : [];
}

// ---------------------------------------------------------------- running

const none = () => ({ text: 'MatchNoDocsQuery', run: () => new Map(), explain: () => null });
/** Every matching unit scores the same. `find(reader, segment)` gives the units. */
const constant = (find, boost, text) => ({
  text,
  run: (r, s) => new Map([...find(r, s)].map((u) => [u, f32(boost)])),
  explain(r, s, u) {
    return this.run(r, s).has(u) ? explanation(f32(boost), text) : null;
  },
});
const all = (scope, boost = 1) => constant((r, s) => r.scope(s, scope).units.keys(), boost, boost === 1 ? '*:*' : `*:*^${boost}`);

/** One BM25-scored thing: `hits(reader, segment)` gives Map(unit → freq). */
function scored({ field, scope, boost, hits, idfOf, label, freqText }) {
  const setup = (r) => {
    const stats = r.field(scope, field.name);
    const part = idfOf(r, stats);
    return { s: scorer(boost, part.value, stats), part };
  };
  // Every keyword has the same length: norms are off for it, so length is 1.
  const lengthOf = (r, s, u) => (field.type === 'text' && field.def.norms !== false ? r.scope(s, scope).units[u].fields.get(field.name).length : 1);
  return {
    text: label,
    run(r, s) {
      const found = hits(r, s);
      if (!found.size) return new Map();
      const { s: sc } = setup(r);
      return new Map([...found].map(([u, freq]) => [u, sc.score(freq, lengthOf(r, s, u))]));
    },
    explain(r, s, u) {
      const freq = hits(r, s).get(u);
      if (!freq) return null;
      const { s: sc, part } = setup(r);
      const score = explainScore(sc, freq, lengthOf(r, s, u), part, freqText?.(freq));
      return explanation(score.value, `weight(${label} in ${r.scope(s, scope).units[u].doc}) [PerFieldSimilarity], result of:`, [score]);
    },
  };
}
const postings = (r, s, scope, name, term) => r.scope(s, scope).fields.get(name)?.terms.get(term) ?? [];

function termQuery(field, scope, term, boost, blendedDf) {
  return scored({
    field, scope, boost,
    label: `${field.name}:${term}`,
    hits: (r, s) => new Map(postings(r, s, scope, field.name, term).map((p) => [p.unit, p.freq])),
    idfOf: (r, stats) => explainIdf(blendedDf?.(r) ?? r.docFreq(scope, field.name, term), stats.docCount),
  });
}
/** BM25F: several fields as one. Counts, lengths and statistics are added up with the fields' weights. */
function combinedQuery(list, scope, term, boost) {
  const label = `CombinedFieldQuery((${list.map(([f]) => f.name).join(' ')})(${term}))`;
  const freqs = (r, s) => {
    const out = new Map();
    for (const [f, w] of list) for (const p of postings(r, s, scope, f.name, term)) out.set(p.unit, (out.get(p.unit) ?? 0) + w * p.freq);
    return out;
  };
  const setup = (r) => {
    const stats = list.map(([f, w]) => ({ ...r.field(scope, f.name), w }));
    const merged = { docCount: Math.max(...stats.map((x) => x.docCount)), total: stats.reduce((n, x) => n + x.w * x.total, 0) };
    const part = explainIdf(Math.max(...list.map(([f]) => r.docFreq(scope, f.name, term))), merged.docCount);
    return { part, s: scorer(boost, part.value, merged) };
  };
  const lengthOf = (r, s, u) => Math.round(list.reduce((n, [f, w]) => n + w * storedLength(r.scope(s, scope).units[u].fields.get(f.name)?.length ?? 0), 0));
  return {
    text: label,
    run(r, s) {
      const found = freqs(r, s);
      if (!found.size) return new Map();
      const { s: sc } = setup(r);
      return new Map([...found].map(([u, freq]) => [u, sc.score(freq, lengthOf(r, s, u))]));
    },
    explain(r, s, u) {
      const freq = freqs(r, s).get(u);
      if (!freq) return null;
      const { s: sc, part } = setup(r);
      const score = explainScore(sc, freq, lengthOf(r, s, u), part, `termFreq=${freq.toFixed(1)}`);
      return explanation(score.value, `weight(${label} in ${r.scope(s, scope).units[u].doc}), result of:`, [score]);
    },
  };
}
/** Synonyms at one position count as one word. */
function synonymQuery(field, scope, terms, boost) {
  return scored({
    field, scope, boost,
    label: `Synonym(${[...terms].sort().map((t) => `${field.name}:${t}`).join(' ')})`,
    hits(r, s) {
      const out = new Map();
      for (const t of terms) for (const p of postings(r, s, scope, field.name, t)) out.set(p.unit, (out.get(p.unit) ?? 0) + p.freq);
      return out;
    },
    idfOf: (r, stats) => explainIdf(Math.max(...terms.map((t) => r.docFreq(scope, field.name, t))), stats.docCount),
    freqText: (freq) => `termFreq=${freq.toFixed(1)}`,
  });
}

/** How often a phrase occurs: exact, or with `slop` moves, each match worth 1 / (1 + distance). */
function phraseFreq(lists, slop) {
  if (lists.some((l) => !l.positions.length)) return 0;
  const cursors = lists.map((l, order) => ({ at: 0, list: l.positions.map((p) => p - l.offset), order })); // positions moved back by the word's place in the phrase
  if (!slop) {
    const others = cursors.slice(1).map((c) => new Set(c.list));
    return cursors[0].list.filter((p) => others.every((o) => o.has(p))).length;
  }
  // Lucene's sloppy matcher: always move the word that is furthest behind.
  let end = Math.max(...cursors.map((c) => c.list[0]));
  const value = (c) => c.list[c.at];
  const queue = [...cursors];
  const pop = () => {
    queue.sort((a, b) => value(a) - value(b) || a.order - b.order);
    return queue.shift();
  };
  const top = () => Math.min(...queue.map(value));
  let freq = 0;
  let c = pop();
  let length = end - value(c);
  let next = queue.length ? top() : Infinity;
  if (!queue.length) return c.list.length;
  for (;;) {
    c.at++;
    if (c.at >= c.list.length) {
      if (length <= slop) freq = f32(freq + f32(1 / (1 + length)));
      return freq;
    }
    end = Math.max(end, value(c));
    if (value(c) > next) {
      queue.push(c);
      if (length <= slop) freq = f32(freq + f32(1 / (1 + length)));
      c = pop();
      next = top();
      length = end - value(c);
    } else length = Math.min(length, end - value(c));
  }
}
/** `words`: [{ terms, offset }] — several terms at the last place for a phrase prefix. */
function phraseQuery(field, scope, words, slop, boost) {
  const label = `${field.name}:"${words.map((w) => (w.terms.length === 1 ? w.terms[0] : `(${w.terms.join(' ')})`)).join(' ')}"${slop ? `~${slop}` : ''}`;
  return scored({
    field, scope, boost, label,
    hits(r, s) {
      const perWord = words.map((w) => {
        const units = new Map();
        for (const t of w.terms) for (const p of postings(r, s, scope, field.name, t)) units.set(p.unit, [...(units.get(p.unit) ?? []), ...p.positions]);
        return { units, offset: w.offset };
      });
      const out = new Map();
      for (const u of perWord[0].units.keys()) {
        if (!perWord.every((w) => w.units.has(u))) continue;
        const freq = phraseFreq(perWord.map((w) => ({ positions: [...w.units.get(u)].sort((a, b) => a - b), offset: w.offset })), slop);
        if (freq) out.set(u, freq);
      }
      return out;
    },
    idfOf(r, stats) {
      const parts = words.flatMap((w) => w.terms.map((t) => explainIdf(r.docFreq(scope, field.name, t), stats.docCount)));
      return parts.length === 1 ? parts[0] : explanation(f32(parts.reduce((sum, p) => sum + p.value, 0)), 'idf, sum of:', parts);
    },
    freqText: (freq) => `phraseFreq=${Number.isInteger(freq) ? freq.toFixed(1) : freq}`,
  });
}

/** Clauses together: bool, and what a match query of several words becomes. */
function boolQuery({ must = [], filter = [], should = [], mustNot = [], minimum = 0 }, text) {
  return {
    text,
    clauses: { must, filter, should },
    run(r, s) {
      let hits = null;
      const narrow = (m, scores) => {
        if (!hits) hits = new Map([...m].map(([u, v]) => [u, scores ? v : 0]));
        else
          for (const [u, v] of hits) {
            if (!m.has(u)) hits.delete(u);
            else if (scores) hits.set(u, v + m.get(u));
          }
      };
      for (const q of must) narrow(q.run(r, s), true);
      for (const q of filter) narrow(q.run(r, s), false);
      const optional = new Map();
      const count = new Map();
      for (const q of should)
        for (const [u, v] of q.run(r, s)) {
          optional.set(u, (optional.get(u) ?? 0) + v);
          count.set(u, (count.get(u) ?? 0) + 1);
        }
      if (!hits) hits = new Map([...optional].filter(([u]) => count.get(u) >= Math.max(1, minimum)));
      else
        for (const [u, v] of hits) {
          if ((count.get(u) ?? 0) < minimum) hits.delete(u);
          else hits.set(u, v + (optional.get(u) ?? 0));
        }
      for (const q of mustNot) for (const u of q.run(r, s).keys()) hits.delete(u);
      return new Map([...hits].map(([u, v]) => [u, f32(v)]));
    },
    explain(r, s, u) {
      const value = this.run(r, s).get(u);
      if (value === undefined) return null;
      const details = [
        ...must.map((q) => q.explain(r, s, u)),
        ...filter.map((q) => explanation(0, 'match on required clause, product of:', [explanation(0, '# clause'), explanation(1, q.text)])),
        ...should.map((q) => q.explain(r, s, u)).filter(Boolean),
      ];
      return explanation(value, 'sum of:', details);
    },
  };
}
function disMax(queries, tie) {
  return {
    text: `(${queries.map((q) => q.text).join(' | ')})${tie ? `~${tie}` : ''}`,
    run(r, s) {
      const best = new Map();
      for (const q of queries)
        for (const [u, v] of q.run(r, s)) {
          const e = best.get(u) ?? { max: 0, sum: 0 };
          best.set(u, { max: Math.max(e.max, v), sum: e.sum + v });
        }
      return new Map([...best].map(([u, { max, sum }]) => [u, f32(max + (sum - max) * f32(tie))]));
    },
    explain(r, s, u) {
      const value = this.run(r, s).get(u);
      if (value === undefined) return null;
      return explanation(value, tie === 1 ? 'sum of:' : tie ? `max plus ${tie} times others of:` : 'max of:', queries.map((q) => q.explain(r, s, u)).filter(Boolean));
    },
  };
}
/** Boolean queries with a single clause are that clause, as Lucene rewrites them. */
function combine(queries, { and = false, minimum = 0 } = {}, text) {
  if (!queries.length) return none();
  if (queries.length === 1) return queries[0];
  return boolQuery(and ? { must: queries } : { should: queries, minimum }, text ?? queries.map((q) => (and ? `+${q.text}` : q.text)).join(' '));
}

/** minimum_should_match: 2, -1, "75%", "-25%", "2<75%". */
export function minimumOf(spec, n) {
  let result = n;
  const s = String(spec).trim();
  if (s.includes('<')) {
    for (const part of s.split(/\s+/)) {
      const [upper, value] = part.split('<');
      if (n <= Number(upper)) return result;
      result = minimumOf(value, n);
    }
    return result;
  }
  const m = /^(-?\d+)(%)?$/.exec(s);
  if (!m) throw Object.assign(new Error(s), { badNumber: s });
  const v = Number(m[1]);
  const calc = m[2] ? Math.trunc((n * v) / 100) : v;
  result = calc < 0 ? n + calc : calc;
  return Math.max(0, result);
}

/** Edits between two words; swapping two neighbours is one when `swaps`. Stops caring above 2. */
export function distance(a, b, swaps = true) {
  const x = [...a];
  const y = [...b];
  if (Math.abs(x.length - y.length) > 2) return 3;
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++)
    for (let j = 1; j <= y.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      if (swaps && i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[x.length][y.length];
}
const editsFor = (fuzziness, term) => {
  const s = String(fuzziness).toUpperCase();
  if (!s.startsWith('AUTO')) return Math.trunc(Number(s));
  const [low, high] = s.includes(':') ? s.slice(5).split(',').map(Number) : [3, 6];
  const n = [...term].length;
  return n < low ? 0 : n < high ? 1 : 2;
};
/** The nearest words of the index, each worth a bit less, with one idf for all (the most common one's). */
function fuzzyQuery(field, scope, term, o, boost) {
  const edits = editsFor(o.fuzziness ?? 'AUTO', term);
  if (!edits) return termQuery(field, scope, term, boost);
  const prefix = [...term].slice(0, Number(o.prefix_length ?? 0)).join('');
  const swaps = (o.fuzzy_transpositions ?? o.transpositions) !== false;
  const max = Number(o.max_expansions ?? 50);
  const plans = new WeakMap();
  const plan = (r) => {
    if (!plans.has(r)) {
      const near = r
        .terms(scope, field.name)
        .filter((t) => t.startsWith(prefix))
        .map((t) => ({ t, d: distance(term, t, swaps) }))
        .filter(({ d }) => d <= edits)
        .map(({ t, d }) => ({ t, weight: d === 0 ? 1 : f32(1 - f32(d / Math.min([...t].length, [...term].length))) }))
        .filter((x) => x.weight > 0)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, max);
      const df = Math.max(0, ...near.map(({ t }) => r.docFreq(scope, field.name, t)));
      plans.set(r, combine(near.map(({ t, weight }) => termQuery(field, scope, t, f32(boost * weight), () => df))));
    }
    return plans.get(r);
  };
  return { text: `${field.name}:${term}~${edits}`, run: (r, s) => plan(r).run(r, s), explain: (r, s, u) => plan(r).explain(r, s, u) };
}
const wildcardRegex = (pattern, insensitive) =>
  new RegExp(`^${[...pattern].map((c, i, a) => (a[i - 1] === '\\' ? c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : c === '\\' ? '' : c === '*' ? '[\\s\\S]*' : c === '?' ? '[\\s\\S]' : c.replace(/[.+^${}()|[\]]/g, '\\$&'))).join('')}$`, insensitive ? 'iu' : 'u');
const termsWhere = (field, scope, test, boost, text) =>
  constant((r, s) => {
    const out = new Set();
    for (const [t, list] of r.scope(s, scope).fields.get(field.name)?.terms ?? []) if (test(t)) for (const p of list) out.add(p.unit);
    return [...out].sort((a, b) => a - b);
  }, boost, text);
const valuesWhere = (field, scope, test, boost, text) =>
  constant((r, s) => {
    const out = [];
    r.scope(s, scope).units.forEach((u, i) => u.fields.get(field.name)?.values.some(test) && out.push(i));
    return out;
  }, boost, text);

const MODIFIERS = { none: (v) => v, log: Math.log10, log1p: (v) => Math.log10(v + 1), log2p: (v) => Math.log10(v + 2), ln: Math.log, ln1p: Math.log1p, ln2p: (v) => Math.log(v + 2), square: (v) => v * v, sqrt: Math.sqrt, reciprocal: (v) => 1 / v };

/** A parsed query made runnable for an index: `index` has name, uuid, fields and analysis. */
export function build(node, index, options = {}) {
  try {
    return make(node, index, options);
  } catch (e) {
    if (e.badNumber === undefined) throw e;
    const reason = `For input string: "${e.badNumber}"`;
    throw new EsError(400, 'query_shard_exception', `failed to create query: ${reason}`, { index_uuid: index.uuid, index: index.name, caused_by: { type: 'number_format_exception', reason } });
  }
}
function make(node, index, { scope = '', boost = 1, names = [], inner = [] }) {
  const { fields, analysis } = index;
  const shardError = (reason, caused_by) => new EsError(400, 'query_shard_exception', reason, { index_uuid: index.uuid, index: index.name, ...(caused_by ? { caused_by } : {}) });
  const failed = (cause) => shardError(`failed to create query: ${cause.reason}`, cause);
  const sub = (n, more = {}) => build(n, index, { scope, boost: 1, names, inner, ...more });
  const mine = Number(node.body?.boost ?? 1);
  if (mine < 0) throw illegal(`negative [boost] are not allowed in [${node.kind}], use a value between 0 and 1 to deboost`);
  const b = f32(boost * mine);

  const value = (f, v) => {
    try {
      return convert(f, v);
    } catch (e) {
      if (!e.cause) throw e;
      if (f.type === 'boolean') throw failed({ type: 'illegal_argument_exception', reason: `Can't parse boolean value [${v}], expected [true] or [false]` });
      throw failed({ type: 'number_format_exception', reason: e.message });
    }
  };
  const searchable = (f) => {
    if (f.def.index === false && (f.def.doc_values === false || f.type === 'text')) throw failed({ type: 'illegal_argument_exception', reason: `Cannot search on field [${f.name}] since it is not indexed${f.type === 'text' ? '.' : ' nor has doc values.'}` });
  };
  const analyzerOf = (f, name) => {
    const a = name ?? f.def.search_analyzer ?? f.def.analyzer ?? 'standard';
    const found = analysis.get(a);
    if (!found) throw shardError(`[${node.kind}] analyzer [${a}] not found`);
    return found;
  };
  const dates = (f, v, upper, o = {}) => {
    const format = o.format ?? f.def.format ?? DEFAULT_FORMAT;
    const ms = dateMath(v, { format, zone: o.time_zone, upper });
    if (ms !== undefined) return ms;
    const reason = `failed to parse date field [${v}] with format [${format}]`;
    throw new EsError(400, 'parse_exception', `${reason}: [${reason}]`, { caused_by: { type: 'illegal_argument_exception', reason, caused_by: { type: 'date_time_parse_exception', reason: 'Failed to parse with all enclosed parsers' } } });
  };

  /** An exact value in a field that isn't analysed (or one term, as it is, in a text field). */
  const exact = (f, v, boostNow, insensitive) => {
    searchable(f);
    if (isNumber(f.type)) {
      // 4.5 in a field of whole numbers matches nothing, it is not cut to 4.
      if (['long', 'integer', 'short', 'byte'].includes(f.type) && !Number.isInteger(Number(v)) && !Number.isNaN(Number(v))) return none();
      const n = value(f, v);
      return valuesWhere(f, scope, (x) => x === n, boostNow, `${f.name}:[${n} TO ${n}]`);
    }
    if (f.type === 'date') {
      const [from, to] = [dates(f, v, false), dates(f, v, true)];
      return valuesWhere(f, scope, (x) => x >= from && x <= to, boostNow, `${f.name}:[${from} TO ${to}]`);
    }
    let term = String(f.type === 'boolean' ? value(f, v) : v);
    if (f.type === 'keyword' && f.def.normalizer) term = analysis.normalizer(f.def.normalizer)(term);
    if (insensitive) return termsWhere(f, scope, (t) => t.toLowerCase() === term.toLowerCase(), boostNow, `${f.name}:${term}`);
    if (f.def.index === false) return valuesWhere(f, scope, (x) => String(x) === term, boostNow, `${f.name}:${term}`);
    return termQuery(f, scope, term, boostNow);
  };

  /** match, one field. */
  const matchField = (f, text, o, boostNow) => {
    if (f.type !== 'text') {
      if (['object', 'nested', 'dense_vector', 'join'].includes(f.type)) return none();
      try {
        if (o.fuzziness !== undefined && f.type === 'keyword') return fuzzyQuery(f, scope, String(text), o, boostNow);
        return exact(f, text, boostNow);
      } catch (e) {
        if (o.lenient) return none();
        throw e;
      }
    }
    searchable(f);
    const tokens = analyzerOf(f, o.analyzer)(String(text));
    if (!tokens.length) return String(o.zero_terms_query ?? 'none').toLowerCase() === 'all' ? all(scope, boostNow) : none();
    const and = String(o.operator ?? 'or').toLowerCase() === 'and';
    const one = (term) => (o.fuzziness === undefined ? termQuery(f, scope, term, boostNow) : fuzzyQuery(f, scope, term, o, boostNow));
    const clauses = wordsOf(tokens).map((w) => {
      if (w.paths) return combine(w.paths.map((p) => (p.length === 1 ? termQuery(f, scope, p[0].token, boostNow) : phraseQuery(f, scope, p.map((t, i) => ({ terms: [t.token], offset: i })), 0, boostNow))));
      return w.terms.length === 1 ? one(w.terms[0]) : synonymQuery(f, scope, w.terms, boostNow);
    });
    const minimum = o.minimum_should_match === undefined ? 0 : minimumOf(o.minimum_should_match, clauses.length);
    if (minimum > clauses.length) return none();
    return combine(clauses, { and, minimum });
  };
  const phraseField = (f, text, o, boostNow, prefix) => {
    if (f.type !== 'text') {
      if (f.type === 'keyword' && !prefix) return exact(f, text, boostNow);
      if (o.lenient) return none();
      if (prefix) throw illegal(`Can only use phrase prefix queries on text fields - not on [${f.name}] which is of type [${f.type}]`);
      return exact(f, text, boostNow);
    }
    searchable(f);
    const tokens = analyzerOf(f, o.analyzer)(String(text));
    if (!tokens.length) return String(o.zero_terms_query ?? 'none').toLowerCase() === 'all' ? all(scope, boostNow) : none();
    if (tokens.some((t) => t.positionLength > 1)) throw notModelled('synonyms of several words inside a phrase query');
    const places = [...new Set(tokens.map((t) => t.position))];
    const words = places.map((p) => ({ terms: tokens.filter((t) => t.position === p).map((t) => t.token), offset: p - places[0] }));
    if (!prefix) return words.length === 1 ? (words[0].terms.length === 1 ? termQuery(f, scope, words[0].terms[0], boostNow) : synonymQuery(f, scope, words[0].terms, boostNow)) : phraseQuery(f, scope, words, Number(o.slop ?? 0), boostNow);
    // The last word is a beginning: any of the first 50 words that start with it.
    return perReader(`${f.name}:"${words.map((w) => w.terms.join(' ')).join(' ')}*"`, (r) => {
      const last = words.at(-1);
      const terms = r.terms(scope, f.name).filter((t) => last.terms.some((x) => t.startsWith(x))).slice(0, Number(o.max_expansions ?? 50));
      if (!terms.length) return none();
      if (words.length === 1) return combine(terms.map((t) => termQuery(f, scope, t, boostNow)));
      return phraseQuery(f, scope, [...words.slice(0, -1), { terms, offset: last.offset }], Number(o.slop ?? 0), boostNow);
    });
  };
  const boolPrefix = (f, text, o, boostNow) => {
    if (f.type !== 'text') return f.type === 'keyword' ? termsWhere(f, scope, (t) => t.startsWith(String(text)), boostNow, `${f.name}:${text}*`) : exact(f, text, boostNow);
    const tokens = analyzerOf(f, o.analyzer)(String(text));
    if (!tokens.length) return none();
    const last = tokens.at(-1);
    const queries = tokens.map((t) =>
      t === last ? termsWhere(f, scope, (x) => x.startsWith(t.token), boostNow, `${f.name}:${t.token}*`) : o.fuzziness === undefined ? termQuery(f, scope, t.token, boostNow) : fuzzyQuery(f, scope, t.token, o, boostNow));
    const minimum = o.minimum_should_match === undefined ? 0 : minimumOf(o.minimum_should_match, queries.length);
    return combine(queries, { and: String(o.operator ?? 'or').toLowerCase() === 'and', minimum });
  };

  const kinds = {
    match_all: () => all(scope, b),
    match_none: none,
    ids: () => constant((r, s) => r.scope(s, '').units.flatMap((u, i) => (node.body.values.map(String).includes(r.searcher.segments[s].docs[u.doc].id) ? [i] : [])), b, 'ids'),
    term() {
      const f = fields.get(node.field);
      if (node.field === '_id') return constant((r, s) => r.scope(s, '').units.flatMap((u, i) => (r.searcher.segments[s].docs[u.doc].id === String(node.value) ? [i] : [])), b, `_id:${node.value}`);
      return f ? exact(f, node.value, b, node.body.case_insensitive === true) : none();
    },
    terms() {
      const f = fields.get(node.field);
      if (!f) return none();
      const queries = node.values.map((v) => exact(f, v, 1));
      return constant((r, s) => new Set(queries.flatMap((q) => [...q.run(r, s).keys()]).sort((x, y) => x - y)), b, `${f.name}:(${node.values.join(' ')})`);
    },
    match() {
      const f = fields.get(node.field);
      return f ? matchField(f, node.value, node.body, b) : none();
    },
    match_phrase() {
      const f = fields.get(node.field);
      return f ? phraseField(f, node.value, node.body, b) : none();
    },
    match_phrase_prefix() {
      const f = fields.get(node.field);
      return f ? phraseField(f, node.value, node.body, b, true) : none();
    },
    match_bool_prefix() {
      const f = fields.get(node.field);
      return f ? boolPrefix(f, node.value, node.body, b) : none();
    },
    multi_match() {
      const o = node.body;
      const type = o.type ?? 'best_fields';
      const wanted = fieldList(o.fields);
      if (!wanted.size) return none();
      const tie = Number(o.tie_breaker ?? (type === 'most_fields' || type === 'bool_prefix' ? 1 : 0));
      if (type === 'cross_fields') return crossFields([...wanted], o, tie);
      const one = { best_fields: matchField, most_fields: matchField, phrase: phraseField, phrase_prefix: (...a) => phraseField(...a, true), bool_prefix: boolPrefix }[type];
      const queries = [...wanted].map(([f, w]) => one(f, o.query, o, f32(b * w)));
      return queries.length === 1 ? queries[0] : disMax(queries, tie);
    },
    combined_fields() {
      const o = node.body;
      const list = [...fieldList(o.fields)];
      if (!list.length) return none();
      for (const [f, w] of list) {
        if (f.type !== 'text') throw failed({ type: 'illegal_argument_exception', reason: `Field [${f.name}] of type [${f.type}] does not support [combined_fields] queries` });
        if (w < 1) throw illegal(`[combined_fields] requires field boosts to be >= 1.0`);
      }
      const name = (f) => f.def.search_analyzer ?? f.def.analyzer ?? 'standard';
      if (new Set(list.map(([f]) => name(f))).size > 1) throw failed({ type: 'illegal_argument_exception', reason: `All fields in [combined_fields] query must have the same search analyzer` });
      const terms = [...new Set(analyzerOf(list[0][0])(String(o.query)).map((t) => t.token))];
      if (!terms.length) return String(o.zero_terms_query ?? 'none').toLowerCase() === 'all' ? all(scope, b) : none();
      const clauses = terms.map((t) => combinedQuery(list, scope, t, b));
      const minimum = o.minimum_should_match === undefined ? 0 : minimumOf(o.minimum_should_match, clauses.length);
      return combine(clauses, { and: String(o.operator ?? 'or').toLowerCase() === 'and', minimum });
    },
    prefix() {
      const f = fields.get(node.field);
      if (!f) return none();
      stringOnly(f, 'prefix');
      const p = f.def.normalizer ? analysis.normalizer(f.def.normalizer)(String(node.value)) : String(node.value);
      const low = p.toLowerCase();
      return termsWhere(f, scope, node.body.case_insensitive === true ? (t) => t.toLowerCase().startsWith(low) : (t) => t.startsWith(p), b, `${f.name}:${p}*`);
    },
    wildcard() {
      const f = fields.get(node.field);
      if (!f) return none();
      stringOnly(f, 'wildcard');
      const re = wildcardRegex(String(node.value), node.body.case_insensitive === true);
      return termsWhere(f, scope, (t) => re.test(t), b, `${f.name}:${node.value}`);
    },
    fuzzy() {
      const f = fields.get(node.field);
      if (!f) return none();
      if (f.type !== 'text' && f.type !== 'keyword') throw illegal(`Can only use fuzzy queries on keyword and text fields - not on [${f.name}] which is of type [${f.type}]`);
      return fuzzyQuery(f, scope, String(node.value), node.body, b);
    },
    range() {
      const f = fields.get(node.field);
      const o = node.body;
      if (!f) return none();
      searchable(f);
      let read = (v) => String(v);
      if (f.type === 'date') read = (v, upper) => dates(f, v, upper, o);
      else if (isNumber(f.type)) read = (v) => (['long', 'integer', 'short', 'byte'].includes(f.type) && typeof v === 'number' ? v : value(f.type === 'scaled_float' ? { ...f, type: 'double' } : f, v));
      else if (f.type === 'boolean') read = (v) => String(value(f, v));
      const from = o.gte !== undefined && o.gte !== null ? read(o.gte, false) : o.gt !== undefined && o.gt !== null ? read(o.gt, true) : undefined;
      const to = o.lte !== undefined && o.lte !== null ? read(o.lte, true) : o.lt !== undefined && o.lt !== null ? read(o.lt, false) : undefined;
      const openFrom = o.gte === undefined || o.gte === null;
      const openTo = o.lte === undefined || o.lte === null;
      const inside = (x) => (from === undefined || (openFrom ? x > from : x >= from)) && (to === undefined || (openTo ? x < to : x <= to));
      const text = `${f.name}:${openFrom && from !== undefined ? '{' : '['}${from ?? '*'} TO ${to ?? '*'}${openTo && to !== undefined ? '}' : ']'}`;
      return f.type === 'text' ? termsWhere(f, scope, inside, b, text) : valuesWhere(f, scope, (x) => inside(typeof x === 'number' ? x : String(x)), b, text);
    },
    exists() {
      const name = node.body.field;
      const f = fields.get(name);
      if (!f || f.def.enabled === false) return none();
      const under = f.type === 'object' || f.type === 'nested' ? `${name}.` : null;
      return constant((r, s) => r.scope(s, scope).units.flatMap((u, i) => ((under ? [...u.fields.keys()].some((k) => k.startsWith(under)) : u.fields.has(name)) ? [i] : [])), b, `FieldExistsQuery [field=${name}]`);
    },
    constant_score() {
      const q = sub(node.filter);
      return constant((r, s) => q.run(r, s).keys(), b, `ConstantScore(${q.text})${b === 1 ? '' : `^${b}`}`);
    },
    bool() {
      const must = node.must.map((n) => sub(n, { boost: b }));
      const should = node.should.map((n) => sub(n, { boost: b }));
      const filter = node.filter.map((n) => sub(n));
      const mustNot = node.must_not.map((n) => sub(n));
      if (!must.length && !should.length && !filter.length && !mustNot.length) return all(scope, b);
      const required = must.length + filter.length > 0;
      let minimum = node.body.minimum_should_match === undefined ? (required || !should.length ? 0 : 1) : minimumOf(node.body.minimum_should_match, should.length);
      if (minimum > should.length) return none();
      if (!required && should.length) minimum = Math.max(1, minimum);
      const text = [...must.map((q) => `+${q.text}`), ...filter.map((q) => `#${q.text}`), ...should.map((q) => q.text), ...mustNot.map((q) => `-${q.text}`)].join(' ');
      if (must.length === 1 && !should.length && !filter.length && !mustNot.length) return must[0];
      if (should.length === 1 && !required && !mustNot.length) return should[0];
      const only = !required && !should.length;
      return boolQuery({ must, should, mustNot, minimum, filter: only ? [all(scope)] : filter }, text);
    },
    dis_max() {
      const queries = node.queries.map((n) => sub(n, { boost: b }));
      return queries.length === 1 ? queries[0] : disMax(queries, Number(node.body.tie_breaker ?? 0));
    },
    nested() {
      const { path } = node.body;
      const f = fields.get(path);
      if (f?.type !== 'nested') {
        if (node.body.ignore_unmapped) return none();
        throw shardError(`[nested] failed to find nested object under path [${path}]`);
      }
      const q = sub(node.query, { scope: path });
      if (node.body.inner_hits) inner.push({ name: node.body.inner_hits.name ?? path, path, query: q, body: node.body.inner_hits });
      return grouped(q, node.body.score_mode ?? 'avg', b, `ToParentBlockJoinQuery (${q.text})`, (r, s, u) => r.scope(s, path).units[u].doc);
    },
    has_child() {
      const { parent, child } = relation(node.body.type, 'child');
      if (!parent) return none();
      const q = sub(node.query);
      const mode = node.body.score_mode ?? 'none';
      const [min, max] = [Number(node.body.min_children ?? 1), Number(node.body.max_children ?? Infinity)];
      return perReader(`has_child(${child})`, (r) => {
        const byParent = new Map();
        r.searcher.segments.forEach((seg, s) => {
          for (const [u, v] of q.run(r, s)) {
            const d = seg.docs[u];
            if (r.searcher.live[s].has(u) && d.join?.kind === child) byParent.set(d.join.parent, [...(byParent.get(d.join.parent) ?? []), v]);
          }
        });
        const score = (d) => {
          const list = d.join?.kind === parent ? byParent.get(d.id) : undefined;
          return list && list.length >= min && list.length <= max ? (mode === 'none' ? b : f32(modeOf(mode, list) * b)) : undefined;
        };
        return byDoc(score, `has_child(${child})`);
      });
    },
    has_parent() {
      const { parent } = relation(node.body.parent_type, 'parent');
      if (!parent) return none();
      const q = sub(node.query);
      return perReader(`has_parent(${parent})`, (r) => {
        const parents = new Map();
        r.searcher.segments.forEach((seg, s) => {
          for (const [u, v] of q.run(r, s)) if (r.searcher.live[s].has(u) && seg.docs[u].join?.kind === parent) parents.set(seg.docs[u].id, v);
        });
        return byDoc((d) => (d.join?.parent !== undefined && parents.has(d.join.parent) ? (node.body.score ? f32(parents.get(d.join.parent) * b) : b) : undefined), `has_parent(${parent})`);
      });
    },
    function_score: () => functionScore(node, sub, index, scope, b, { shardError, failed, dates }),
    knn() {
      const q = knnQuery(node.body, index, scope, { shardError, failed, filters: node.filter.map((n) => sub(n)), boost: b });
      return node.body.k === undefined && node.body.num_candidates === undefined ? q : perReader(q.text, (r) => limitTo(q, r, Number(node.body.k ?? node.body.num_candidates)));
    },
  };

  /** ["name^3", "desc*"] → Map(field → weight). */
  const fieldList = (specs) => {
    const wanted = new Map();
    for (const spec of listOf(specs)) {
      const [pattern, w] = String(spec).split('^');
      const found = pattern.includes('*')
        ? [...fields.values()].filter((f) => wildcardRegex(pattern).test(f.name) && (isNumber(f.type) || ['text', 'keyword', 'boolean', 'date'].includes(f.type)))
        : [fields.get(pattern)].filter(Boolean);
      for (const f of found) wanted.set(f, (wanted.get(f) ?? 1) * Number(w ?? 1));
    }
    return wanted;
  };
  const stringOnly = (f, what) => {
    if (f.type !== 'keyword' && f.type !== 'text') throw shardError(`Can only use ${what} queries on keyword, text and wildcard fields - not on [${f.name}] which is of type [${f.type}]`);
  };
  const relation = (type, side) => {
    for (const f of fields.values())
      if (f.type === 'join')
        for (const [parent, c] of Object.entries(f.def.relations ?? {})) for (const child of listOf(c)) if ((side === 'child' ? child : parent) === type) return { parent, child };
    if (node.body.ignore_unmapped) return {};
    throw shardError(`[${node.kind}] join field [${type}] doesn't hold [${type}] as a ${side}`);
  };
  /** All fields of one analyzer read as one big field: each word is looked for in any of them, with one idf. */
  const crossFields = (list, o, tie) => {
    const groups = new Map();
    for (const [f, w] of list) {
      const key = f.type === 'text' ? o.analyzer ?? f.def.search_analyzer ?? f.def.analyzer ?? 'standard' : f.type === 'keyword' ? 'keyword' : f.name;
      groups.set(key, [...(groups.get(key) ?? []), [f, w]]);
    }
    const queries = [...groups.values()].map((group) => {
      if (group.length === 1) return matchField(group[0][0], o.query, o, f32(b * group[0][1]));
      const [first] = group[0];
      const tokens = first.type === 'text' ? analyzerOf(first, o.analyzer)(String(o.query)).map((t) => t.token) : [String(o.query)];
      if (!tokens.length) return none();
      const words = tokens.map((term) =>
        perReader(`blended(${term})`, (r) => {
          const dfs = blend(r, scope, group.map(([f]) => f), term);
          return disMax(group.map(([f, w], i) => termQuery(f, scope, term, f32(b * w), () => dfs[i])), tie);
        }));
      const minimum = o.minimum_should_match === undefined ? 0 : minimumOf(o.minimum_should_match, words.length);
      return combine(words, { and: String(o.operator ?? 'or').toLowerCase() === 'and', minimum });
    });
    return queries.length === 1 ? queries[0] : disMax(queries, tie);
  };

  const made = kinds[node.kind]();
  if (node.body?._name !== undefined) names.push({ name: node.body._name, query: made });
  return made;
}

/** ES's BlendedTermQuery: the fields of a word share the highest document frequency, a little apart. */
function blend(r, scope, fields, term) {
  const df = fields.map((f) => r.docFreq(scope, f.name, term));
  let maxDoc = r.searcher.segments.reduce((n, _, s) => n + r.scope(s, scope).units.length, 0);
  const max = Math.max(...df);
  if (!max) return df;
  maxDoc = Math.min(maxDoc, ...fields.map((f, i) => (df[i] ? r.field(scope, f.name).total : Infinity)));
  const order = df.map((_, i) => i).sort((a, b) => df[b] - df[a]);
  let actual = Math.min(maxDoc, max);
  let previous = df[order[0]];
  const out = [...df];
  for (const i of order) {
    if (!df[i]) break;
    if (previous > df[i]) actual++;
    out[i] = Math.min(maxDoc, actual);
    previous = df[i];
  }
  return out;
}

/** A query whose plan depends on the shard's words (prefixes, joins): made once per reader. */
function perReader(text, make) {
  const made = new WeakMap();
  const get = (r) => {
    if (!made.has(r)) made.set(r, make(r));
    return made.get(r);
  };
  return { text, run: (r, s) => get(r).run(r, s), explain: (r, s, u) => get(r).explain(r, s, u) };
}
const byDoc = (score, text) => ({
  text,
  run(r, s) {
    const out = new Map();
    r.searcher.segments[s].docs.forEach((d, u) => {
      const v = score(d);
      if (v !== undefined) out.set(u, v);
    });
    return out;
  },
  explain(r, s, u) {
    const v = score(r.searcher.segments[s].docs[u]);
    return v === undefined ? null : explanation(v, text);
  },
});
const modeOf = (mode, list) => (mode === 'max' ? Math.max(...list) : mode === 'min' ? Math.min(...list) : mode === 'none' ? 0 : list.reduce((a, x) => a + x, 0) / (mode === 'avg' ? list.length : 1));
/** Hits of nested objects as hits of their documents. */
function grouped(q, mode, boost, text, parentOf) {
  const group = (r, s) => {
    const out = new Map();
    for (const [u, v] of q.run(r, s)) {
      const p = parentOf(r, s, u);
      out.set(p, [...(out.get(p) ?? []), { u, v }]);
    }
    return out;
  };
  return {
    text,
    run: (r, s) => new Map([...group(r, s)].map(([p, list]) => [p, f32(modeOf(mode, list.map((x) => x.v)) * boost)])),
    explain(r, s, p) {
      const list = group(r, s).get(p);
      if (!list) return null;
      return explanation(f32(modeOf(mode, list.map((x) => x.v)) * boost), `Score based on ${list.length} child docs in range from ${list[0].u} to ${list.at(-1).u}, using score mode ${mode[0].toUpperCase()}${mode.slice(1)}`, mode === 'none' ? [] : [q.explain(r, s, list[0].u)]);
    },
  };
}

/** Analysed tokens as places of a sentence: one word, synonyms at the same place, or side paths of several words. */
function wordsOf(tokens) {
  const end = (t) => t.position + (t.positionLength ?? 1);
  if (!tokens.some((t) => t.positionLength > 1)) return [...new Set(tokens.map((t) => t.position))].map((p) => ({ terms: [...new Set(tokens.filter((t) => t.position === p).map((t) => t.token))] }));
  const out = [];
  const last = Math.max(...tokens.map(end));
  for (let from = tokens[0].position; from < last; ) {
    // The next place that every path goes through.
    let to = from + 1;
    while (tokens.some((t) => t.position < to && t.position >= from && end(t) > to)) to++;
    const inside = tokens.filter((t) => t.position >= from && end(t) <= to);
    if (inside.length && inside.every((t) => t.position === from && end(t) === to)) out.push({ terms: inside.map((t) => t.token) });
    else if (inside.length) {
      const paths = [];
      const go = (at, path) => {
        if (at === to) paths.push(path);
        else for (const t of inside.filter((x) => x.position === at)) go(end(t), [...path, t]);
      };
      go(from, []);
      out.push({ paths });
    }
    from = to;
  }
  return out;
}

function functionScore(node, sub, index, scope, boost, { shardError, failed, dates }) {
  const o = node.body;
  const q = sub(node.query);
  const pick = (name, value, allowed) => {
    if (value !== undefined && !allowed.includes(value)) throw illegal(`illegal ${name} [${value}]`);
    return value ?? 'multiply';
  };
  const scoreMode = pick('score_mode', o.score_mode, ['multiply', 'sum', 'avg', 'first', 'max', 'min']);
  const boostMode = pick('boost_mode', o.boost_mode, ['multiply', 'replace', 'sum', 'avg', 'max', 'min']);
  const maxBoost = Number(o.max_boost ?? MAX);
  const valuesOf = (r, s, u, name) => r.scope(s, scope).units[u].fields.get(name)?.values ?? [];

  const functions = node.functions.map((fn) => {
    const filter = fn.filter && sub(fn.filter);
    const weight = fn.weight === undefined ? 1 : Number(fn.weight);
    const made = { filter, weight, weighted: fn.weight !== undefined, value: () => 1, text: () => 'constant score 1.0 - no function provided' };
    if (fn.kind === 'field_value_factor') {
      const { field, factor = 1, modifier = 'none', missing } = fn.def;
      const f = index.fields.get(field);
      const lack = `Unable to find a field mapper for field [${field}]. No 'missing' value defined.`;
      if (!f && missing === undefined) throw failed({ type: 'exception', reason: lack });
      if (f && !isNumber(f.type) && f.type !== 'date') throw failed({ type: 'illegal_argument_exception', reason: `Field [${field}] of type [${f.type}] can't be used for field_value_factor` });
      const mod = String(modifier).toLowerCase();
      made.value = (r, s, u) => {
        const v = f ? valuesOf(r, s, u, field)[0] ?? missing : missing;
        if (v === undefined) throw new EsError(500, 'exception', `Missing value for field [${field}]`);
        const n = MODIFIERS[mod](v * f32(factor));
        if (n < 0 || !Number.isFinite(n)) throw illegal(n < 0 ? `field value function must not produce negative scores, but got: [${n}] for field value: [${v}]` : `Result of field modification [${mod}(${v})] must be a number`);
        return n;
      };
      made.text = () => `field value function: ${mod}(doc['${field}'].value${missing === undefined ? '' : `?:${Number(missing).toFixed(1)}`} * factor=${Number.isInteger(factor) ? factor.toFixed(1) : factor})`;
    } else if (fn.kind) {
      const { multi_value_mode: many, ...rest } = fn.def;
      const [field] = Object.keys(rest);
      const p = rest[field] ?? {};
      const f = index.fields.get(field);
      if (many && many !== 'min') throw notModelled('multi_value_mode other than min');
      if (!f) throw new EsError(400, 'parsing_exception', `unknown field [${field}]`);
      const date = f.type === 'date';
      if (!date && !isNumber(f.type)) throw new EsError(400, 'parsing_exception', `field [${field}] is of type [${f.type}], but only numeric types are supported.`);
      if (p.scale === undefined || (!date && p.origin === undefined)) throw failed({ type: 'parse_exception', reason: date ? '[scale] must be set for date fields.' : 'both [scale] and [origin] must be set for numeric fields.' });
      const origin = date ? dates(f, p.origin ?? 'now', false) : Number(p.origin);
      const scale = date ? duration(p.scale, 'scale') : Number(p.scale);
      const offset = p.offset === undefined ? 0 : date ? duration(p.offset, 'offset') : Number(p.offset);
      const decay = Number(p.decay ?? 0.5);
      if (!(scale > 0)) throw illegal('scale must be > 0.0.');
      if (!(decay > 0 && decay < 1)) throw illegal('decay must be in the range (0..1).');
      const curve = {
        gauss: (v) => Math.exp((0.5 * v * v) / ((0.5 * scale * scale) / Math.log(decay))),
        exp: (v) => Math.exp((Math.log(decay) / scale) * v),
        linear: (v) => Math.max(0, (scale / (1 - decay) - v) / (scale / (1 - decay))),
      }[fn.kind];
      made.value = (r, s, u) => {
        const list = valuesOf(r, s, u, field);
        return list.length ? curve(Math.min(...list.map((v) => Math.max(0, Math.abs(v - origin) - offset)))) : 1;
      };
      made.text = () => `Function for field ${field}:`;
    }
    return made;
  });
  const factorOf = (r, s, u) => {
    const used = functions.filter((fn) => !fn.filter || fn.filter.run(r, s).has(u));
    if (!used.length) return { factor: 1, used };
    const values = used.map((fn) => fn.value(r, s, u) * fn.weight);
    const sum = values.reduce((x, v) => x + v, 0);
    const factor = { multiply: () => values.reduce((x, v) => x * v, 1), sum: () => sum, avg: () => sum / used.reduce((x, fn) => x + fn.weight, 0), first: () => values[0], max: () => Math.max(...values), min: () => Math.min(...values) }[scoreMode]();
    return { factor, used, values };
  };
  const together = (score, factor) => {
    const limited = Math.min(factor, maxBoost);
    return f32(boost * { multiply: score * limited, replace: limited, sum: score + limited, avg: (score + limited) / 2, max: Math.max(score, limited), min: Math.min(score, limited) }[boostMode]);
  };
  void shardError;
  return {
    text: `function score (${q.text})`,
    run(r, s) {
      const out = new Map();
      const live = r.searcher.live[s];
      for (const [u, v] of q.run(r, s)) {
        if (scope === '' && !live.has(u)) continue; // a deleted document's missing value is nobody's error
        const score = together(v, factorOf(r, s, u).factor);
        if (o.min_score === undefined || score >= Number(o.min_score)) out.set(u, score);
      }
      return out;
    },
    explain(r, s, u) {
      const base = q.explain(r, s, u);
      if (!base) return null;
      const { factor, used, values } = factorOf(r, s, u);
      const parts = used.map((fn, i) => {
        const own = explanation(f32(values[i] / fn.weight), fn.text());
        const inner = fn.weighted ? explanation(f32(values[i]), 'product of:', [own, explanation(fn.weight, 'weight')]) : own;
        return fn.filter ? explanation(f32(values[i]), 'function score, product of:', [explanation(1, `match filter: ${fn.filter.text}`), inner]) : inner;
      });
      const combined = !parts.length ? explanation(1, 'No function matched') : parts.length === 1 && !used[0].filter ? parts[0] : explanation(f32(factor), `function score, score mode [${scoreMode}]`, parts);
      const top = { multiply: 'function score, product of:', sum: 'sum of', avg: 'avg of', max: 'max of', min: 'min of', replace: 'min of:' }[boostMode];
      return explanation(together(base.value, factor), top, [...(boostMode === 'replace' ? [] : [base]), explanation(f32(Math.min(factor, maxBoost)), 'min of:', [combined, explanation(maxBoost, 'maxBoost')])]);
    },
  };
}

/** Nearest neighbours by looking at every vector: exact, where a real HNSW graph is approximate. */
export function knnQuery(o, index, scope, { shardError, failed, filters, boost = 1 }) {
  const f = index.fields.get(o.field);
  if (!f) throw failed({ type: 'illegal_argument_exception', reason: `field [${o.field}] does not exist in the mapping` });
  if (f.type !== 'dense_vector') throw shardError(`[knn] queries are only supported on [dense_vector] fields`);
  const q = o.query_vector;
  if (!Array.isArray(q)) throw illegal('either [query_vector_builder] or [query_vector] must be provided');
  const dims = f.def.dims ?? firstLength(index, o.field);
  if (dims !== undefined && q.length !== dims) throw failed({ type: 'illegal_argument_exception', reason: `The query vector has a different number of dimensions [${q.length}] than the document vectors [${dims}].` });
  const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
  const similarity = f.def.similarity ?? 'cosine';
  const score = {
    cosine: (v) => (1 + dot(q, v) / (Math.hypot(...q) * Math.hypot(...v))) / 2,
    dot_product: (v) => (1 + dot(q, v)) / 2,
    l2_norm: (v) => 1 / (1 + v.reduce((n, x, i) => n + (x - q[i]) ** 2, 0)),
    max_inner_product: (v) => (dot(q, v) < 0 ? 1 / (1 - dot(q, v)) : dot(q, v) + 1),
  }[similarity];
  return {
    text: `knn(${o.field})`,
    run(r, s) {
      const out = new Map();
      const allowed = filters.map((x) => x.run(r, s));
      r.scope(s, scope).units.forEach((u, i) => {
        const v = u.fields.get(o.field)?.values[0];
        if (!v || !r.searcher.live[s].has(u.doc) || !allowed.every((m) => m.has(i))) return;
        const n = f32(score(v));
        if (o.similarity === undefined || n >= Number(o.similarity)) out.set(i, f32(n * boost));
      });
      return out;
    },
    explain(r, s, u) {
      const v = this.run(r, s).get(u);
      return v === undefined ? null : explanation(v, `within top k documents`);
    },
  };
}
const firstLength = (index, name) => {
  for (const sh of index.shards ?? []) for (const seg of sh.searcher.segments) for (const d of seg.docs) if (d.fields.get(name)) return d.fields.get(name).values[0].length;
  return undefined;
};
/** Only the best `k` of one shard. */
export function limitTo(q, r, k) {
  const best = r.searcher.segments
    .flatMap((_, s) => [...q.run(r, s)].map(([u, v]) => ({ s, u, v })))
    .sort((a, b) => b.v - a.v || a.s - b.s || a.u - b.u)
    .slice(0, k);
  return {
    text: q.text,
    run: (_, s) => new Map(best.filter((x) => x.s === s).sort((a, b) => a.u - b.u).map((x) => [x.u, x.v])),
    explain: (_, s, u) => (best.some((x) => x.s === s && x.u === u) ? q.explain(r, s, u) : null),
  };
}
