// The model of Elasticsearch 9.6: one node with its indices and aliases.
// `handle({ method, path, query, text })` answers a REST request with
// `{ status, body }`, the way deps/reference/answers.json recorded it from the
// real server. What isn't modelled is refused with `not_in_this_lab`, never guessed.
import { randomBytes } from 'node:crypto';

import { createAnalysis } from './analysis.mjs';
import { explanation } from './bm25.mjs';
import { duration } from './dates.mjs';
import { EsError, illegal, noSuchIndex, notModelled, parsing } from './errors.mjs';
import { FIXED, Index, checkName, checkSettings, flatSettings, nameError, uuid } from './indices.mjs';
import { mergeMapping, parseDocument, parseMapping } from './mapping.mjs';
import { locator } from './positions.mjs';
import { build, parseQuery } from './query.mjs';
import { invalid, parseSearch, pickSource, runSearch } from './search.mjs';
import { Reader } from './shard.mjs';

export const VERSION = '9.6.0';
const NODE = 'lab-node-1';
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const listOf = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const wildcard = (p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replaceAll('*', '.*')}$`);
const byName = (a, b) => (a.name < b.name ? -1 : 1);
/** A partial document over a stored one: objects are merged, everything else (arrays too) is replaced. */
const merge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isObject(v) && isObject(out[k]) ? merge(out[k], v) : v;
  return out;
};
const ok = (body = { acknowledged: true }, status = 200) => ({ status, body });
const needBody = (body) => {
  if (body === undefined) throw new EsError(400, 'parse_exception', 'request body is required');
  return body;
};

export function createCluster() {
  const indices = new Map();
  const aliases = new Map(); // alias → Map(index → { filter?, is_write_index? })
  const pits = new Map();
  const tasks = new Map();
  const clusterId = uuid();

  // ---------------------------------------------------------------- names

  /** The indices behind a name: an index, an alias, a pattern, or several with commas. */
  function resolve(expression = '_all', { missing = 'fail' } = {}) {
    const found = new Map(); // index → alias filter, or null for "everything"
    const add = (index, filter = null) => found.set(index, found.has(index) && !(filter && found.get(index)) ? null : filter);
    const addAlias = (alias) => {
      for (const [n, o] of aliases.get(alias)) add(indices.get(n), o.filter ?? null);
    };
    for (const part of String(expression).split(',').filter(Boolean)) {
      if (part === '_all') for (const i of indices.values()) add(i);
      else if (part.includes('*')) {
        const re = wildcard(part);
        for (const i of indices.values()) if (re.test(i.name)) add(i);
        for (const a of aliases.keys()) if (re.test(a)) addAlias(a);
      } else if (indices.has(part)) add(indices.get(part));
      else if (aliases.has(part)) addAlias(part);
      else if (part.startsWith('_')) throw nameError(part, "must not start with '_'.");
      else if (missing === 'fail') throw noSuchIndex(part);
    }
    return [...found].map(([index, filter]) => ({ index, filter: filter && parseQuery(filter, locator('{}')) })).sort((a, b) => byName(a.index, b.index));
  }
  const named = (expression) => resolve(expression).map((x) => x.index);

  /** The one index a write goes to; a new one when nothing has the name. */
  function writable(name) {
    if (indices.has(name)) return indices.get(name);
    if (!aliases.has(name)) return createIndex(name, {});
    const list = [...aliases.get(name)];
    const chosen = list.find(([, o]) => o.is_write_index) ?? (list.length === 1 && list[0][1].is_write_index !== false ? list[0] : undefined);
    if (!chosen) throw illegal(`no write index is defined for alias [${name}]. The write index may be explicitly disabled using is_write_index=false or the alias points to multiple indices without one being designated as a write index`);
    return indices.get(chosen[0]);
  }
  /** The one index a read by id goes to. */
  function readable(name) {
    const found = named(name);
    if (found.length !== 1) throw illegal(`${aliases.has(name) ? 'alias' : 'index expression'} [${name}] has more than one index associated with it [${found.map((i) => i.name).join(', ')}], can't execute a single index op`);
    return found[0];
  }
  function createIndex(name, body) {
    checkName(name);
    if (indices.has(name)) throw new EsError(400, 'resource_already_exists_exception', `index [${name}/${indices.get(name).uuid}] already exists`, { index_uuid: indices.get(name).uuid, index: name });
    if (aliases.has(name)) throw nameError(name, 'already exists as alias');
    for (const k of Object.keys(body)) if (!['settings', 'mappings', 'aliases'].includes(k)) throw new EsError(400, 'parse_exception', `unknown key [${k}] for create index`);
    const index = new Index(name, body);
    for (const a of Object.keys(body.aliases ?? {})) checkAlias(a);
    indices.set(name, index);
    for (const [a, o] of Object.entries(body.aliases ?? {})) putAlias(a, name, o);
    return index;
  }
  function dropIndex(index) {
    index.close();
    indices.delete(index.name);
    for (const [a, m] of aliases) {
      m.delete(index.name);
      if (!m.size) aliases.delete(a);
    }
  }
  function checkAlias(alias) {
    if (indices.has(alias)) throw new EsError(400, 'invalid_alias_name_exception', `Invalid alias name [${alias}]: an index, data stream, ESQL view, or ESQL dataset exists with the same name as the alias`);
    if (/^[_+-]/.test(alias) || /[\\/*?"<>| ,#]/.test(alias)) throw new EsError(400, 'invalid_alias_name_exception', `Invalid alias name [${alias}]: must not contain special characters or start with '_', '-', or '+'`);
  }
  function checkAliasOptions(o) {
    for (const k of Object.keys(o)) {
      if (['routing', 'index_routing', 'search_routing', 'is_hidden'].includes(k)) throw notModelled(`the alias option [${k}]`);
      if (!['filter', 'is_write_index', 'must_exist'].includes(k)) throw parsing(`unknown field [${k}]`);
    }
  }
  function putAlias(alias, name, o = {}) {
    checkAliasOptions(o);
    if (!aliases.has(alias)) aliases.set(alias, new Map());
    aliases.get(alias).set(name, { ...(o.filter ? { filter: o.filter } : {}), ...(o.is_write_index === undefined ? {} : { is_write_index: o.is_write_index }) });
  }
  function dropAlias(alias, name) {
    aliases.get(alias)?.delete(name);
    if (!aliases.get(alias)?.size) aliases.delete(alias);
  }
  const aliasesOf = (name) => Object.fromEntries([...aliases].filter(([, m]) => m.has(name)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([a, m]) => [a, m.get(name)]));

  // ---------------------------------------------------------------- writing

  const number = (v, name) => {
    if (v === undefined) return undefined;
    if (!/^-?\d+$/.test(String(v))) throw illegal(`Failed to parse long parameter [${name}] with value [${v}]`, { caused_by: { type: 'number_format_exception', reason: `For input string: "${v}"` } });
    return Number(v);
  };
  function versionOf(o) {
    const [ifSeqNo, ifPrimaryTerm, version] = ['if_seq_no', 'if_primary_term', 'version'].map((k) => number(o[k], k));
    const versionType = o.version_type ?? 'internal';
    if (!['internal', 'external', 'external_gte'].includes(versionType)) throw illegal(`No version type match [${versionType}]`);
    if (ifSeqNo !== undefined && ifPrimaryTerm === undefined) throw invalid('ifSeqNo is set, but primary term is [0]');
    if (ifSeqNo === undefined && ifPrimaryTerm !== undefined) throw invalid(`ifSeqNo is unassigned, but primary term is [${ifPrimaryTerm}]`);
    if (version !== undefined && versionType === 'internal') throw invalid('internal versioning can not be used for optimistic concurrency control. Please use `if_seq_no` and `if_primary_term` instead');
    if (versionType !== 'internal' && version === undefined) throw invalid(`illegal version value [-3] for version type [${versionType.toUpperCase()}]`);
    return { ifSeqNo, ifPrimaryTerm, version, versionType };
  }
  const answer = (index, entry, result) => ({ _index: index.name, _id: entry.id, _version: entry.version, result, _shards: index.copies, _seq_no: entry.seqNo, _primary_term: 1 });

  /** Indexes one document. `text` is its JSON as it was sent, for the positions in messages. */
  function put(index, id, source, { create = false, routing, text, ...rest } = {}) {
    if (id !== undefined && Buffer.byteLength(id) > 512) throw invalid(`id [${id}] is too long, must be no longer than 512 bytes but was: ${Buffer.byteLength(id)}`);
    const version = versionOf(rest);
    const key = id ?? randomBytes(15).toString('base64url');
    const { mapping, ...parsed } = parseDocument(source, { id: key, routing, mapping: index.mapping, analysis: index.analysis, where: locator(text ?? JSON.stringify(source)) });
    const entry = index.shardOf(key, routing).write(key, { source, routing, ...parsed }, { ...version, create, uuid: index.uuid, index: index.name });
    if (mapping) index.setMapping(mapping);
    index.schedule();
    return { status: entry.existed ? 200 : 201, body: answer(index, entry, entry.existed ? 'updated' : 'created') };
  }
  function remove(index, id, { routing, ...rest } = {}) {
    const entry = index.shardOf(id, routing).write(id, { deleted: true }, { ...versionOf(rest), uuid: index.uuid, index: index.name });
    index.schedule();
    return { status: entry.existed ? 200 : 404, body: answer(index, entry, entry.existed ? 'deleted' : 'not_found') };
  }
  function update(index, id, body, { routing, ...rest } = {}) {
    for (const k of Object.keys(body)) {
      if (['script', 'scripted_upsert'].includes(k)) throw notModelled('scripted updates', 'Send a partial `doc`, or read, change and index with if_seq_no.');
      if (!['doc', 'upsert', 'doc_as_upsert', 'detect_noop', '_source'].includes(k)) throw new EsError(400, 'x_content_parse_exception', `[1:2] [UpdateRequest] unknown field [${k}]`);
    }
    if (!isObject(body.doc)) throw invalid('script or doc is missing');
    versionOf(rest);
    const shard = index.shardOf(id, routing);
    const old = shard.get(id);
    if (!old) {
      const source = body.doc_as_upsert ? body.doc : body.upsert;
      if (!source) throw new EsError(404, 'document_missing_exception', `[${id}]: document missing`, { index_uuid: index.uuid, shard: String(shard.number), index: index.name });
      return put(index, id, source, { routing, create: true });
    }
    const source = merge(old.source, body.doc);
    const stale = rest.if_seq_no !== undefined && Number(rest.if_seq_no) !== old.seqNo;
    if (!stale && body.detect_noop !== false && JSON.stringify(source) === JSON.stringify(old.source)) return ok({ ...answer(index, old, 'noop'), _shards: { total: 0, successful: 0, failed: 0 } });
    return put(index, id, source, { routing: old.routing, ...rest });
  }

  const checkRefresh = (v) => {
    if (v !== undefined && !['', 'true', 'false', 'wait_for'].includes(String(v))) throw illegal(`Unknown value for refresh: [${v}].`);
  };
  /** Does what `refresh=` asks for, after the writes to these indices. True when it forced one. */
  async function afterWrite(value, touched) {
    if (value === undefined || value === 'false') return false;
    if (value === 'wait_for') {
      await Promise.all([...touched].map((i) => i.dirty && new Promise((done) => i.waiting.push(done))));
      return false;
    }
    for (const i of touched) i.refresh();
    return true;
  }
  const withRefresh = ({ _index, _id, _version, result, ...rest }, forced) => ({ _index, _id, _version, result, ...(forced && result !== 'noop' ? { forced_refresh: true } : {}), ...rest });
  /** One write by a route of its own. */
  const single = (run) => async ({ p, query, body, text }) => {
    checkRefresh(query.refresh);
    const { refresh, timeout: _t, wait_for_active_shards: _w, retry_on_conflict: _r, require_alias: _a, ...o } = query;
    const index = writable(p.index);
    const r = run(index, p.id, { body, text, ...o });
    return { status: r.status, body: withRefresh(r.body, await afterWrite(refresh, [index])) };
  };
  const indexDoc = (create) => single((index, id, { body, op_type: op, ...o }) => put(index, id, needBody(body), { ...o, create: create || op === 'create' }));

  async function bulk(text, fallback, query) {
    checkRefresh(query.refresh);
    const lines = text.split('\n');
    if (lines.pop() !== '') throw illegal('The bulk request must be terminated by a newline [\\n]');
    const json = (n) => {
      try {
        return JSON.parse(lines[n]);
      } catch {
        throw new EsError(400, 'x_content_parse_exception', `[${n + 1}:1] the line is not valid JSON`);
      }
    };
    // The whole request is read first: one broken line refuses all of it.
    const actions = [];
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const [[op, meta]] = Object.entries(json(i));
      if (!['create', 'delete', 'index', 'update'].includes(op)) throw illegal(`Malformed action/metadata line [${i + 1}], expected field [create], [delete], [index] or [update] but found [${op}]`);
      for (const k of Object.keys(meta)) if (!['_index', '_id', 'routing', 'version', 'version_type', 'if_seq_no', 'if_primary_term', 'retry_on_conflict', 'require_alias'].includes(k)) throw illegal(`Action/metadata line [${i + 1}] contains an unknown parameter [${k}]`);
      const { _index: name = fallback, _id, retry_on_conflict: _r, require_alias: _a, ...o } = meta;
      if (name === undefined) throw invalid('index is missing');
      const action = { op, name, id: _id === undefined || _id === null ? undefined : String(_id), o };
      if (action.id === undefined && (op === 'delete' || op === 'update')) throw invalid('id is missing');
      if (op !== 'delete') {
        if (++i >= lines.length) throw invalid('no requests added');
        Object.assign(action, { source: json(i), text: lines[i] });
      }
      actions.push(action);
    }
    if (!actions.length) throw invalid('no requests added');
    const started = Date.now();
    const touched = new Set();
    const items = actions.map(({ op, name, id, o, source, text: line }) => {
      let index;
      try {
        index = writable(name);
        const r = op === 'delete' ? remove(index, id, o) : op === 'update' ? update(index, id, source, o) : put(index, id, source, { ...o, create: op === 'create', text: line });
        touched.add(index);
        return { op, ...r };
      } catch (e) {
        if (!(e instanceof EsError)) throw e;
        return { op, failed: { _index: index?.name ?? name, _id: id ?? null, status: e.status, error: e.cause() } };
      }
    });
    const forced = await afterWrite(query.refresh, touched);
    return ok({ errors: items.some((i) => i.failed), took: Date.now() - started, items: items.map(({ op, status, body, failed }) => ({ [op]: failed ?? { ...withRefresh(body, forced), status } })) });
  }

  // ---------------------------------------------------------------- reading

  const shardsFor = (index, routing) => (routing === undefined ? index.shards : [...new Set(String(routing).split(',').map((r) => index.shardOf(r, r)))]);
  const targetsOf = (list, routing) => list.map(({ index, filter }) => ({ index, filter, shards: shardsFor(index, routing).map((s) => ({ number: s.number, searcher: s.searcher })) }));
  const sourceParam = (q) => {
    if (q._source_includes !== undefined || q._source_excludes !== undefined) return { includes: q._source_includes?.split(',') ?? [], excludes: q._source_excludes?.split(',') ?? [] };
    if (q._source === undefined) return undefined;
    return q._source === 'true' || q._source === '' ? true : q._source === 'false' ? false : q._source.split(',');
  };
  const IN_URL = ['size', 'from', 'track_total_hits', 'track_scores', 'explain', 'version', 'seq_no_primary_term', 'timeout'];

  function pointInTime({ id, keep_alive: keep }) {
    const pit = pits.get(id);
    if (!pit || pit.until < Date.now()) {
      pits.delete(id);
      throw new EsError(404, 'search_context_missing_exception', `No search context found for id [${id}]`);
    }
    if (keep) pit.until = Date.now() + duration(keep, 'keep_alive');
    return pit.targets;
  }
  function search(name, body = {}, text, query) {
    const started = Date.now();
    const all = { ...body };
    for (const k of IN_URL) if (query[k] !== undefined) all[k] = /^-?\d+$/.test(query[k]) ? Number(query[k]) : query[k] === 'false' ? false : query[k] === 'true' || query[k] === '' ? true : query[k];
    if (query.sort !== undefined)
      all.sort = query.sort.split(',').map((s) => {
        const [field, order] = s.split(':');
        return order ? { [field]: order } : field;
      });
    if (sourceParam(query) !== undefined) all._source = sourceParam(query);
    const request = parseSearch(all, locator(text));
    if (all.pit && name !== undefined) throw invalid('[indices] cannot be used with point in time. Do not specify any index with point in time.');
    const targets = all.pit ? pointInTime(all.pit) : targetsOf(resolve(name, { missing: query.ignore_unavailable === 'true' ? 'skip' : 'fail' }), query.routing);
    const { pit_id: id, ...out } = runSearch(request, targets, { dfs: query.search_type === 'dfs_query_then_fetch', pitId: all.pit?.id, node: NODE });
    return ok({ ...(id ? { pit_id: id } : {}), took: Date.now() - started, ...out });
  }
  function count({ p, body, text, query }) {
    for (const k of Object.keys(body ?? {})) if (k !== 'query') throw parsing(`request does not support [${k}]`);
    const request = parseSearch({ ...(body?.query ? { query: body.query } : {}), size: 0, track_total_hits: true }, locator(text));
    const r = runSearch(request, targetsOf(resolve(p.index), query.routing));
    return ok({ count: r.hits.total.value, _shards: r._shards });
  }
  function getDoc(index, id, query) {
    const doc = index.shardOf(id, query.routing).get(id);
    if (!doc) return ok({ _index: index.name, _id: id, found: false }, 404);
    const source = pickSource(doc.source, sourceParam(query));
    return ok({ _index: index.name, _id: id, _version: doc.version, _seq_no: doc.seqNo, _primary_term: 1, ...(doc.routing === undefined ? {} : { _routing: doc.routing }), ...(doc.ignored.length ? { _ignored: doc.ignored } : {}), found: true, ...(source === undefined ? {} : { _source: source }) });
  }
  function mget({ p, body, query }) {
    const docs = needBody(body).docs ?? body.ids?.map((_id) => ({ _id }));
    if (!docs?.length) throw invalid('no documents to get');
    return ok({
      docs: docs.map((d, i) => {
        const name = d._index ?? p.index;
        if (name === undefined) throw invalid(`index is missing for doc ${i}`);
        try {
          return getDoc(readable(name), String(d._id), { ...query, ...(d.routing ? { routing: d.routing } : {}), ...(d._source === undefined ? {} : { _source: String(d._source) }) }).body;
        } catch (e) {
          if (!(e instanceof EsError)) throw e;
          return { _index: name, _id: String(d._id), error: e.body().error };
        }
      }),
    });
  }
  function explain({ p, query, body, text }) {
    const index = readable(p.index);
    const node = parseQuery(needBody(body).query, locator(text));
    const shard = index.shardOf(p.id, query.routing);
    const r = new Reader(shard.searcher, shard.number);
    for (const [s, seg] of shard.searcher.segments.entries()) {
      const u = seg.docs.findIndex((d, i) => d.id === p.id && shard.searcher.live[s].has(i));
      if (u < 0) continue;
      const tree = build(node, index).explain(r, s, u);
      return ok({ _index: index.name, _id: p.id, matched: Boolean(tree), explanation: tree ?? explanation(0, 'no matching term') });
    }
    return ok({ _index: index.name, _id: p.id, matched: false }, 404);
  }
  /** The documents a query finds, as a search would see them now. */
  function scan(list, queryBody, text, path = ['query']) {
    const node = queryBody ? parseQuery(queryBody, locator(text), path) : { kind: 'match_all', body: {} };
    return targetsOf(list).flatMap(({ index, filter, shards }) => {
      const q = build(node, index);
      const only = filter && build(filter, index);
      return shards.flatMap(({ number: n, searcher }) => {
        const r = new Reader(searcher, n);
        return searcher.segments.flatMap((seg, s) => {
          const allowed = only?.run(r, s);
          return [...q.run(r, s).keys()].filter((u) => searcher.live[s].has(u) && (!allowed || allowed.has(u))).sort((a, b) => a - b).map((u) => ({ index, doc: seg.docs[u] }));
        });
      });
    });
  }

  // ---------------------------------------------------------------- many documents at once

  const report = (started, o) => ({ took: Date.now() - started, timed_out: false, ...o, noops: 0, retries: { bulk: 0, search: 0 }, throttled_millis: 0, requests_per_second: -1, throttled_until_millis: 0 });
  const wantsRefresh = (query) => query.refresh === 'true' || query.refresh === '';
  /** `wait_for_completion=false`: the answer is a task to ask about later. Here it is always done already. */
  function finished(query, action, description, { status, body }) {
    if (query.wait_for_completion !== 'false') return { status, body };
    const id = tasks.size + 1;
    const { total, updated, created, deleted, batches, version_conflicts } = body;
    tasks.set(`${NODE}:${id}`, { completed: true, task: { node: NODE, id, type: 'transport', action, status: { total, updated, created, deleted, batches, version_conflicts, noops: 0 }, description, cancellable: true, cancelled: false }, response: body });
    return ok({ task: `${NODE}:${id}` });
  }
  function reindex({ body, text, query }) {
    const started = Date.now();
    for (const k of Object.keys(needBody(body))) {
      if (['script', 'slice'].includes(k)) throw notModelled(`[${k}] in a reindex`);
      if (!['source', 'dest', 'conflicts', 'max_docs'].includes(k)) throw new EsError(400, 'x_content_parse_exception', `[1:2] [reindex] unknown field [${k}]`);
    }
    const { source = {}, dest = {}, conflicts } = body;
    if (dest.pipeline) throw notModelled('ingest pipelines');
    for (const k of Object.keys(source)) if (!['index', 'query', 'size', '_source'].includes(k)) throw notModelled(`[${k}] in the source of a reindex`);
    if (!listOf(source.index).length) throw invalid('use _all if you really want to copy from all existing indexes');
    if (!dest.index) throw invalid('index is missing');
    const from = resolve(listOf(source.index).join(','));
    const to = aliases.has(dest.index) ? writable(dest.index).name : dest.index;
    if (from.some((x) => x.index.name === to)) throw invalid(`reindex cannot write into an index its reading from [${to}]`);
    const docs = scan(from, source.query, text, ['source', 'query']).slice(0, body.max_docs === undefined ? undefined : Number(body.max_docs));
    const target = docs.length ? writable(dest.index) : indices.get(to);
    const out = { total: docs.length, updated: 0, created: 0, deleted: 0, batches: Math.ceil(docs.length / Number(source.size ?? 1000)), version_conflicts: 0 };
    const failures = [];
    for (const { doc } of docs) {
      try {
        const external = dest.version_type && dest.version_type !== 'internal' ? { version: doc.version, version_type: dest.version_type } : {};
        out[put(target, doc.id, pickSource(doc.source, source._source), { ...external, routing: doc.routing, create: dest.op_type === 'create' }).body.result]++;
      } catch (e) {
        if (!(e instanceof EsError)) throw e;
        if (e.status === 409) out.version_conflicts++;
        if (e.status !== 409 || conflicts !== 'proceed') failures.push({ index: target.name, id: doc.id, cause: e.cause(), status: e.status });
      }
    }
    if (wantsRefresh(query)) target?.refresh();
    return finished(query, 'indices:data/write/reindex', `reindex from [${listOf(source.index).join(', ')}] to [${dest.index}]`, { status: failures[0]?.status ?? 200, body: { ...report(started, out), failures } });
  }
  const byQuery = (what) => ({ p, query, body, text }) => {
    const started = Date.now();
    if (body?.script) throw notModelled('scripts');
    if (what === 'delete' && !body?.query) throw invalid('query is missing');
    const list = resolve(p.index);
    const docs = scan(list, body?.query, text);
    for (const { index, doc } of docs) {
      if (what === 'delete') remove(index, doc.id, { routing: doc.routing });
      else put(index, doc.id, doc.source, { routing: doc.routing });
    }
    if (wantsRefresh(query)) for (const { index } of list) index.refresh();
    const out = { total: docs.length, ...(what === 'delete' ? { deleted: docs.length } : { updated: docs.length, deleted: 0 }), batches: Math.ceil(docs.length / 1000), version_conflicts: 0 };
    return finished(query, `indices:data/write/${what}/byquery`, `${what}-by-query [${p.index}]`, ok({ ...report(started, out), failures: [] }));
  };

  // ---------------------------------------------------------------- aliases

  function getAlias({ p }) {
    const names = p.index === undefined ? [...indices.keys()] : named(p.index).map((i) => i.name);
    const wanted = p.alias?.split(',').map(wildcard);
    const out = {};
    for (const n of names) {
      const own = Object.entries(aliasesOf(n)).filter(([a]) => !wanted || wanted.some((r) => r.test(a)));
      if (own.length || !wanted) out[n] = { aliases: Object.fromEntries(own) };
    }
    return Object.keys(out).length || !wanted || p.alias.includes('*') ? ok(out) : ok({ error: `alias [${p.alias}] missing`, status: 404 }, 404);
  }
  /** All actions or none: a search sees the aliases as they were before or after, never in between. */
  function changeAliases(actions = []) {
    if (!actions.length) throw invalid('Must specify at least one alias action');
    const leaving = new Set(actions.flatMap((a) => (a.remove_index ? named(a.remove_index.index).map((i) => i.name) : [])));
    const drops = [];
    const steps = [];
    for (const action of actions) {
      const [[kind, { index, indices: many, alias, aliases: others, ...o }]] = Object.entries(action);
      if (!['add', 'remove', 'remove_index'].includes(kind)) throw new EsError(400, 'x_content_parse_exception', `[1:14] [aliases] unknown field [${kind}]`);
      if (index === undefined && many === undefined) throw illegal('One of [index] or [indices] is required');
      const list = named(listOf(many ?? index).join(','));
      if (kind === 'remove_index') {
        drops.push(() => list.forEach(dropIndex));
        continue;
      }
      const names = listOf(others ?? alias);
      if (!names.length) throw illegal('One of [alias] or [aliases] is required');
      checkAliasOptions(o);
      for (const a of names) {
        if (kind === 'add') {
          if (!leaving.has(a)) checkAlias(a);
          if (o.filter) for (const i of list) build(parseQuery(o.filter, locator('{}')), i);
          steps.push(() => list.forEach((i) => putAlias(a, i.name, o)));
        } else {
          const has = list.filter((i) => aliases.get(a)?.has(i.name));
          if (!has.length && o.must_exist !== false) throw new EsError(404, 'aliases_not_found_exception', `aliases [${a}] missing`, { 'resource.type': 'aliases', 'resource.id': a });
          steps.push(() => has.forEach((i) => dropAlias(a, i.name)));
        }
      }
    }
    // Indices go first, so that an alias can take the name of one.
    for (const run of [...drops, ...steps]) run();
    return ok({ acknowledged: true, errors: false });
  }

  // ---------------------------------------------------------------- analysis, settings, health

  function analyze({ p, body, query }) {
    const name = p.index ?? query.index;
    const index = name === undefined ? null : readable(name);
    const analysis = index?.analysis ?? createAnalysis();
    for (const k of Object.keys(needBody(body))) {
      if (['explain', 'attributes'].includes(k)) throw notModelled(`[${k}] in _analyze`);
      if (!['text', 'analyzer', 'field', 'tokenizer', 'filter', 'char_filter', 'normalizer'].includes(k)) throw new EsError(400, 'x_content_parse_exception', `[1:2] [analyze_request] unknown field [${k}]`);
    }
    if (body.text === undefined) throw invalid('text is missing');
    const whole = (fn) => (t) => [{ token: fn(t), start_offset: 0, end_offset: t.length, type: 'word', position: 0 }];
    let run;
    if (body.field !== undefined) {
      if (!index) throw illegal('analysis based on a specific field requires an index');
      const f = index.fields.get(body.field);
      run = f?.type === 'text' ? analysis.get(f.def.analyzer ?? 'standard') : f?.type === 'keyword' ? (f.def.normalizer ? whole(analysis.normalizer(f.def.normalizer)) : analysis.get('keyword')) : analysis.get('standard');
    } else if (body.analyzer !== undefined) {
      run = analysis.get(body.analyzer);
      if (!run) throw illegal(`failed to find ${index ? '' : 'global '}analyzer [${body.analyzer}]`);
    } else if (body.normalizer !== undefined) {
      const normalize = analysis.normalizer(body.normalizer);
      if (!normalize) throw illegal(`failed to find normalizer under [${body.normalizer}]`);
      run = whole(normalize);
    } else if (body.tokenizer !== undefined || body.filter || body.char_filter) {
      try {
        run = analysis.custom({ tokenizer: body.tokenizer ?? 'keyword', filter: body.filter, char_filter: body.char_filter });
      } catch (e) {
        const m = e instanceof EsError && /failed to find (\w+) under name \[(.*)\]/.exec(e.message);
        throw m ? illegal(`failed to find global ${m[1]} under [${m[2]}]`) : e;
      }
    } else run = analysis.get('standard');
    const tokens = [];
    let position = 0;
    let offset = 0;
    for (const text of listOf(body.text).map(String)) {
      const list = run(text);
      for (const t of list) tokens.push({ ...t, position: t.position + position, start_offset: t.start_offset + offset, end_offset: t.end_offset + offset });
      position += (list.at(-1)?.position ?? -1) + 101;
      offset += text.length + 1;
    }
    return ok({ tokens });
  }
  function health(list) {
    const primaries = list.reduce((n, i) => n + i.shards.length, 0);
    const missing = list.reduce((n, i) => n + i.shards.length * i.replicas, 0);
    return ok({ cluster_name: 'offerpath-lab', status: missing ? 'yellow' : 'green', timed_out: false, number_of_nodes: 1, number_of_data_nodes: 1, active_primary_shards: primaries, active_shards: primaries, relocating_shards: 0, initializing_shards: 0, unassigned_shards: missing, unassigned_primary_shards: 0, delayed_unassigned_shards: 0, number_of_pending_tasks: 0, number_of_in_flight_fetch: 0, task_max_waiting_in_queue_millis: 0, active_shards_percent_as_number: primaries + missing ? (100 * primaries) / (primaries + missing) : 100 });
  }
  const liveCount = (s) => s.searcher.live.reduce((n, set) => n + set.size, 0);
  function cat({ p, query }) {
    if (!['indices', 'shards'].includes(p.kind)) throw notModelled(`_cat/${p.kind}`, 'It has _cat/indices and _cat/shards.');
    if (query.format !== 'json') throw notModelled('the text tables of _cat', 'Ask for format=json.');
    const list = named(p.index);
    const rows =
      p.kind === 'indices'
        ? list.map((i) => ({ health: i.replicas ? 'yellow' : 'green', status: 'open', index: i.name, uuid: i.uuid, pri: String(i.shards.length), rep: String(i.replicas), 'docs.count': String(i.shards.reduce((n, s) => n + liveCount(s), 0)) }))
        : list.flatMap((i) => i.shards.flatMap((s) => [{ index: i.name, shard: String(s.number), prirep: 'p', state: 'STARTED', docs: String(liveCount(s)), node: NODE }, ...Array.from({ length: i.replicas }, () => ({ index: i.name, shard: String(s.number), prirep: 'r', state: 'UNASSIGNED', docs: null, node: null }))]));
    const columns = query.h?.split(',');
    return ok(columns ? rows.map((r) => Object.fromEntries(columns.map((k) => [k, r[k] ?? null]))) : rows);
  }
  function changeSettings({ p, body }) {
    const change = flatSettings(needBody(body).settings ?? body);
    checkSettings(change);
    const list = named(p.index);
    const fixed = Object.keys(change).filter((k) => FIXED.includes(k)).map((k) => `index.${k}`);
    if (fixed.length)
      throw illegal(`Can't update non dynamic setting(s) [[${fixed.join(', ')}]] for open indices [[${list.map((i) => `${i.name}/${i.uuid}`).join(', ')}]]. The setting(s) [[${fixed.join(', ')}]] cannot be modified on an index once it is created. You will need to create a new index with the desired setting(s) and reindex your data. See https://www.elastic.co/docs/api/doc/elasticsearch/operation/operation-reindex`);
    for (const i of list) i.change(change);
    return ok();
  }
  const shardCounts = (list) => ({ total: list.reduce((n, i) => n + i.shards.length * (1 + i.replicas), 0), successful: list.reduce((n, i) => n + i.shards.length, 0), failed: 0 });
  function refresh({ p }) {
    const list = named(p.index);
    for (const i of list) i.refresh();
    return ok({ _shards: shardCounts(list) });
  }

  // ---------------------------------------------------------------- the routes

  const WRITE = ['refresh', 'routing', 'if_seq_no', 'if_primary_term', 'version', 'version_type', 'op_type', 'timeout', 'wait_for_active_shards', 'retry_on_conflict', 'require_alias'];
  const READ = ['routing', '_source', '_source_includes', '_source_excludes', 'refresh', 'realtime', 'preference'];
  const SEARCH = [...IN_URL, 'sort', '_source', '_source_includes', '_source_excludes', 'search_type', 'routing', 'ignore_unavailable', 'allow_no_indices', 'expand_wildcards', 'request_cache', 'preference', 'typed_keys', 'max_concurrent_shard_requests', 'ccs_minimize_roundtrips', 'allow_partial_search_results'];
  const ADMIN = ['timeout', 'master_timeout', 'wait_for_active_shards', 'ignore_unavailable', 'allow_no_indices', 'expand_wildcards', 'local', 'include_defaults'];
  const MANY = ['refresh', 'conflicts', 'wait_for_completion', 'routing', 'slices', 'timeout', 'wait_for_active_shards', 'requests_per_second', 'max_docs', 'require_alias', 'scroll_size'];

  /** [methods, pattern, the URL parameters it knows, handler] */
  const ROUTES = [
    ['GET HEAD', '/', [], () => ok({ name: NODE, cluster_name: 'offerpath-lab', cluster_uuid: clusterId, version: { number: VERSION, build_flavor: 'default', build_type: 'lab', build_hash: 'offerpath-model', build_date: '2026-12-31T00:00:00.000Z', build_snapshot: false, lucene_version: '10.5.2', minimum_wire_compatibility_version: '8.19.0', minimum_index_compatibility_version: '8.0.0' }, tagline: 'You Know, for Search' })],
    ['GET POST', '/_analyze', ['index'], analyze],
    ['GET POST', '/:index/_analyze', [], analyze],
    ['POST PUT', '/_bulk', WRITE, ({ text, query }) => bulk(text, undefined, query)],
    ['POST PUT', '/:index/_bulk', WRITE, ({ p, text, query }) => bulk(text, p.index, query)],
    ['GET POST', '/_search', SEARCH, ({ body, text, query }) => search(undefined, body, text, query)],
    ['GET POST', '/:index/_search', SEARCH, ({ p, body, text, query }) => search(p.index, body, text, query)],
    ['GET POST', '/_count', SEARCH, count],
    ['GET POST', '/:index/_count', SEARCH, count],
    ['GET POST', '/:index/_explain/:id', ['routing'], explain],
    ['POST', '/:index/_pit', ['keep_alive', 'ignore_unavailable', 'routing', 'preference', 'allow_partial_search_results'], ({ p, query }) => {
      if (!query.keep_alive) throw invalid('[keep_alive] is not specified');
      const targets = targetsOf(resolve(p.index), query.routing);
      const id = randomBytes(30).toString('base64url');
      pits.set(id, { targets, until: Date.now() + duration(query.keep_alive, 'keep_alive') });
      const n = targets.reduce((m, x) => m + x.shards.length, 0);
      return ok({ id, _shards: { total: n, successful: n, skipped: 0, failed: 0 } });
    }],
    ['DELETE', '/_pit', [], ({ body }) => {
      const { id } = needBody(body);
      const shards = pits.get(id)?.targets.reduce((n, x) => n + x.shards.length, 0) ?? 0;
      return ok({ succeeded: pits.delete(id), num_freed: shards }, shards ? 200 : 404);
    }],
    ['GET POST', '/_mget', READ, mget],
    ['GET POST', '/:index/_mget', READ, mget],
    ['POST', '/_reindex', MANY, reindex],
    ['GET', '/_tasks/:id', ['wait_for_completion', 'timeout'], ({ p }) => {
      if (!tasks.has(p.id)) throw new EsError(404, 'resource_not_found_exception', `task [${p.id}] isn't running and hasn't stored its results`);
      return ok(tasks.get(p.id));
    }],
    ['POST', '/:index/_delete_by_query', MANY, byQuery('delete')],
    ['POST', '/:index/_update_by_query', MANY, byQuery('update')],
    ['PUT POST', '/:index/_doc/:id', WRITE, indexDoc(false)],
    ['POST', '/:index/_doc', WRITE, indexDoc(false)],
    ['PUT POST', '/:index/_create/:id', WRITE, indexDoc(true)],
    ['GET HEAD', '/:index/_doc/:id', READ, ({ p, query }) => getDoc(readable(p.index), p.id, query)],
    ['GET HEAD', '/:index/_source/:id', READ, ({ p, query }) => {
      const r = getDoc(readable(p.index), p.id, query);
      if (r.status === 404) throw new EsError(404, 'resource_not_found_exception', `Document not found [${p.index}]/[${p.id}]`);
      return ok(r.body._source);
    }],
    ['DELETE', '/:index/_doc/:id', WRITE, single((index, id, { body: _b, text: _t, ...o }) => remove(index, id, o))],
    ['POST', '/:index/_update/:id', WRITE, single((index, id, { body, text: _t, ...o }) => update(index, id, needBody(body), o))],
    ['GET POST', '/_refresh', ADMIN, refresh],
    ['GET POST', '/:index/_refresh', ADMIN, refresh],
    ['POST', '/:index/_forcemerge', ['max_num_segments', 'only_expunge_deletes', 'flush', 'wait_for_completion', ...ADMIN], ({ p }) => {
      const list = named(p.index);
      for (const i of list) {
        i.refresh();
        for (const s of i.shards) s.merge();
      }
      return ok({ _shards: shardCounts(list) });
    }],
    ['GET', '/_alias', ADMIN, getAlias],
    ['GET HEAD', '/_alias/:alias', ADMIN, getAlias],
    ['GET', '/:index/_alias', ADMIN, getAlias],
    ['GET HEAD', '/:index/_alias/:alias', ADMIN, getAlias],
    ['PUT POST', '/:index/_alias/:alias', ADMIN, ({ p, body }) => changeAliases([{ add: { ...body, index: p.index, alias: p.alias } }])],
    ['DELETE', '/:index/_alias/:alias', ADMIN, ({ p }) => changeAliases([{ remove: { index: p.index, alias: p.alias } }])],
    ['POST', '/_aliases', ADMIN, ({ body }) => changeAliases(needBody(body).actions)],
    ['GET', '/_mapping', ADMIN, () => ok(Object.fromEntries(named().map((i) => [i.name, { mappings: i.mapping }])))],
    ['GET', '/:index/_mapping', ADMIN, ({ p }) => ok(Object.fromEntries(named(p.index).map((i) => [i.name, { mappings: i.mapping }])))],
    ['GET', '/:index/_mapping/field/:field', ADMIN, ({ p }) =>
      ok(Object.fromEntries(named(p.index).map((i) => {
        const f = i.fields.get(p.field);
        return [i.name, { mappings: f ? { [p.field]: { full_name: p.field, mapping: { [p.field.split('.').at(-1)]: f.def } } } : {} }];
      })))],
    ['PUT POST', '/:index/_mapping', [...ADMIN, 'write_index_only'], ({ p, body }) => {
      const list = named(p.index);
      const made = list.map((i) => mergeMapping(i.mapping, parseMapping(needBody(body), i.analysis)));
      list.forEach((i, n) => i.setMapping(made[n]));
      return ok();
    }],
    ['GET', '/:index/_settings', [...ADMIN, 'flat_settings'], ({ p, query }) => {
      if (query.flat_settings === 'true') throw notModelled('flat_settings');
      return ok(Object.fromEntries(named(p.index).map((i) => [i.name, { settings: i.showSettings() }])));
    }],
    ['PUT', '/:index/_settings', [...ADMIN, 'preserve_existing', 'reopen'], changeSettings],
    ['GET POST', '/:index/_search_shards', ['routing'], ({ p, query }) => {
      const [index] = named(p.index);
      return ok({ nodes: { [NODE]: { name: NODE } }, indices: { [index.name]: {} }, shards: shardsFor(index, query.routing).map((s) => [{ state: 'STARTED', primary: true, node: NODE, shard: s.number, index: index.name }]) });
    }],
    ['GET', '/_cluster/health', ['wait_for_status', 'level', ...ADMIN], () => health([...indices.values()])],
    ['GET', '/_cluster/health/:index', ['wait_for_status', 'level', ...ADMIN], ({ p }) => health(named(p.index))],
    ['GET', '/_cat/:kind', ['h', 'v', 's', 'bytes'], cat],
    ['GET', '/_cat/:kind/:index', ['h', 'v', 's', 'bytes'], cat],
    ['PUT', '/:index', ADMIN, ({ p, body }) => {
      createIndex(p.index, body ?? {});
      return ok({ acknowledged: true, shards_acknowledged: true, index: p.index });
    }],
    ['HEAD', '/:index', ADMIN, ({ p }) => ok('', p.index.split(',').every((n) => n.includes('*') || indices.has(n) || aliases.has(n)) ? 200 : 404)],
    ['GET', '/:index', ADMIN, ({ p }) => ok(Object.fromEntries(named(p.index).map((i) => [i.name, { aliases: aliasesOf(i.name), mappings: i.mapping, settings: i.showSettings() }])))],
    ['DELETE', '/:index', ADMIN, ({ p, query }) => {
      const names = p.index.split(',');
      for (const n of names) {
        if (n === '_all' || n.includes('*')) throw illegal('Wildcard expressions or all indices are not allowed');
        if (aliases.has(n)) throw illegal(`The provided expression [${n}] matches an alias, specify the corresponding concrete indices instead.`);
        if (!indices.has(n) && query.ignore_unavailable !== 'true') throw noSuchIndex(n);
      }
      for (const n of names) if (indices.has(n)) dropIndex(indices.get(n));
      return ok();
    }],
  ].map(([methods, pattern, params, run]) => ({ methods: methods.split(' '), parts: pattern.split('/').slice(1), params, run }));

  function route(method, path) {
    const parts = path.split('/').slice(1).map(decodeURIComponent);
    let found = false;
    for (const r of ROUTES) {
      if (r.parts.length !== parts.length) continue;
      const p = {};
      const fits = r.parts.every((x, i) => {
        if (!x.startsWith(':')) return x === parts[i];
        p[x.slice(1)] = parts[i];
        // "/_something/…" is an API, never an index of that name.
        return parts[i] !== '' && !(i === 0 && parts.length > 1 && parts[0].startsWith('_') && parts[0] !== '_all');
      });
      if (!fits) continue;
      if (r.methods.includes(method)) return { r, p };
      found = true;
    }
    return { found };
  }
  const REAL_APIS = /^\/_(nodes|xpack|license|ingest|ilm|slm|index_template|component_template|data_stream|security|sql|query|scripts|snapshot|synonyms|msearch|stats|cluster|search|async_search|inference|field_caps|resolve|enrich|ml|watcher|transform|rollup|tasks|cat|flush|render)|\/_(msearch|stats|validate|rollover|termvectors|mtermvectors|terms_enum|field_caps|segments|recovery|clone|split|shrink|close|open|flush|eql|async_search|cache|block|rank_eval|knn_search|search)(\/|$)/;
  const REAL_PARAMS = { q: 'Send a query in the body.', scroll: 'Use search_after with a point in time, which is what Elasticsearch recommends.', filter_path: '', pipeline: '', df: '', analyzer: '', rest_total_hits_as_int: '', terminate_after: '', stored_fields: '', include_named_queries_score: '', batched_reduce_size: '', lenient: '', default_operator: '', suggest_field: '', docvalue_fields: '' };

  async function handle({ method, path, query = {}, text = '' }) {
    try {
      const { r, p, found } = route(method, path);
      if (!r) {
        if (found) return { status: 405, body: { error: `Incorrect HTTP method for uri [${path}] and method [${method}]`, status: 405 } };
        if (REAL_APIS.test(path)) throw notModelled(`the API ${method} ${path}`);
        return { status: 400, body: { error: `no handler found for uri [${path}] and method [${method}]` } };
      }
      if (p.index?.startsWith('_') && REAL_APIS.test(path)) throw notModelled(`the API ${method} ${path}`);
      for (const k of Object.keys(query)) {
        if (['pretty', 'human', 'error_trace', 'format'].includes(k) || r.params.includes(k)) continue;
        if (Object.hasOwn(REAL_PARAMS, k)) throw notModelled(`the URL parameter [${k}]`, REAL_PARAMS[k]);
        throw illegal(`request [${path}] contains unrecognized parameter: [${k}]`);
      }
      let body;
      if (text && !path.endsWith('/_bulk')) {
        try {
          body = JSON.parse(text);
        } catch {
          throw new EsError(400, 'x_content_parse_exception', '[1:1] the request body is not valid JSON');
        }
      }
      return await r.run({ p, query, body, text });
    } catch (e) {
      if (e instanceof EsError) return { status: e.status, body: e.body() };
      throw e;
    }
  }

  return {
    handle,
    /** Ends the refresh timers, so that nothing keeps the process alive. */
    close() {
      for (const i of indices.values()) i.close();
    },
  };
}
