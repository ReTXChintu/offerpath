// A model of Azure Cosmos DB for NoSQL, shaped like `@azure/cosmos` v4 (a
// container's items and item). The real emulator needs Docker or a Windows
// installer, so the lessons use this one.
//
//   const cosmos = createCosmos({ now: () => clock.now(), sleep: clock.sleep });
//   const orders = cosmos.container('orders', { partitionKey: '/customerId', partitions: 4, throughput: 4000 });
//   await orders.items.create({ id: 'o-1', customerId: 'c-7', total: 90 });
//   const { resource, requestCharge } = await orders.item('o-1', 'c-7').read();
//
// Modelled: ids unique per partition key value, point reads, create, upsert,
// replace, patch and delete with etags, SQL queries (SELECT, WHERE, ORDER BY,
// OFFSET LIMIT, COUNT and SUM), pages, a request charge for everything, one
// physical partition or a fan-out, a request-unit budget per physical partition
// and second with 429, and the client's own retries.
// Simplified: charges are round numbers near Azure's (1 RU per KB for a point
// read, 5.5 per KB for a write, 2.5 per partition and a little per item for a
// query); every query is served by an index; one region, always strong
// consistency; no bulk, stored procedures, change feed or vectors.
import { randomUUID } from 'node:crypto';

export class ErrorResponse extends Error {
  constructor(code, message, more = {}) {
    super(message);
    this.name = 'ErrorResponse';
    this.code = code;
    Object.assign(this, more);
  }
}

const kb = (doc) => Math.max(1, Math.ceil(Buffer.byteLength(JSON.stringify(doc)) / 1024));
const round = (n) => Math.round(n * 100) / 100;
const hash = (v) => {
  let h = 2166136261;
  for (const c of JSON.stringify(v)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  // A final mix, so that similar keys land far apart.
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};
const at = (doc, path) => path.split('/').filter(Boolean).reduce((o, k) => o?.[k], doc);

// ---- The SQL of Cosmos DB, the part the lessons need ------------------------

function tokenize(sql) {
  const out = [];
  const re = /\s+|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|(\d+(?:\.\d+)?)|(@\w+)|([A-Za-z_]\w*)|(!=|<>|<=|>=|\|\||[=<>(),.*[\]{}:+\-/])/gy;
  let last = 0;
  for (let m; last < sql.length && (m = re.exec(sql)); last = re.lastIndex) {
    if (m[1]) out.push({ t: 'str', v: m[1].slice(1, -1).replace(/\\(.)/g, '$1') });
    else if (m[2]) out.push({ t: 'num', v: Number(m[2]) });
    else if (m[3]) out.push({ t: 'param', v: m[3] });
    else if (m[4]) out.push({ t: 'word', v: m[4] });
    else if (m[5]) out.push({ t: 'op', v: m[5] });
  }
  if (last < sql.length) throw new ErrorResponse(400, `Syntax error, invalid token at "${sql.slice(last, last + 12)}".`);
  return out;
}

const AGGREGATES = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX']);
const FUNCTIONS = {
  STARTSWITH: (a, b) => typeof a === 'string' && a.startsWith(b),
  ENDSWITH: (a, b) => typeof a === 'string' && a.endsWith(b),
  CONTAINS: (a, b) => typeof a === 'string' && a.includes(b),
  ARRAY_CONTAINS: (a, b) => Array.isArray(a) && a.some((x) => JSON.stringify(x) === JSON.stringify(b)),
  IS_DEFINED: (a) => a !== undefined,
  LOWER: (a) => a?.toLowerCase?.(),
  UPPER: (a) => a?.toUpperCase?.(),
};

function parse(sql, params) {
  const toks = tokenize(sql);
  let i = 0;
  const bad = (what) => {
    throw new ErrorResponse(400, `Syntax error, ${what}${toks[i] ? ` near '${toks[i].v}'` : ' at the end of the query'}.`);
  };
  const word = (w) => toks[i]?.t === 'word' && toks[i].v.toUpperCase() === w;
  const eatWord = (w) => word(w) && ++i;
  const op = (o) => toks[i]?.t === 'op' && toks[i].v === o;
  const eat = (o) => op(o) && ++i;
  const need = (o) => eat(o) || bad(`expected '${o}'`);
  let alias = 'c';
  const paths = [];

  const primary = () => {
    const tok = toks[i++];
    if (!tok) bad('something is missing');
    if (tok.t === 'num' || tok.t === 'str') return { k: 'lit', v: tok.v };
    if (tok.t === 'param') {
      const p = params.find((x) => x.name === tok.v);
      if (!p) throw new ErrorResponse(400, `Parameter '${tok.v}' has no value: it is missing from "parameters".`);
      return { k: 'lit', v: p.value };
    }
    if (tok.t === 'op' && tok.v === '(') {
      const e = expr();
      need(')');
      return e;
    }
    if (tok.t === 'op' && tok.v === '-') {
      const e = primary();
      return { k: 'lit', v: -e.v };
    }
    if (tok.t === 'op' && tok.v === '*') return { k: 'star' };
    if (tok.t !== 'word') {
      i--;
      bad('unexpected token');
    }
    const upper = tok.v.toUpperCase();
    if (['TRUE', 'FALSE', 'NULL', 'UNDEFINED'].includes(upper)) return { k: 'lit', v: { TRUE: true, FALSE: false, NULL: null }[upper] };
    if (eat('(')) {
      const args = [];
      if (!eat(')')) {
        do args.push(expr());
        while (eat(','));
        need(')');
      }
      if (AGGREGATES.has(upper)) return { k: 'agg', fn: upper, arg: args[0] };
      if (!FUNCTIONS[upper]) throw new ErrorResponse(400, `'${tok.v}' is not a function this lab's Cosmos DB knows.`);
      return { k: 'call', fn: upper, args };
    }
    const path = [tok.v];
    for (;;) {
      if (eat('.')) path.push(toks[i++]?.v ?? bad('a property name is missing'));
      else if (eat('[')) {
        path.push(toks[i++]?.v);
        need(']');
      } else break;
    }
    paths.push(path);
    return { k: 'path', path };
  };
  const compare = () => {
    const l = primary();
    for (const o of ['=', '!=', '<>', '<=', '>=', '<', '>'])
      if (eat(o)) return { k: 'cmp', op: o === '<>' ? '!=' : o, l, r: primary() };
    const not = word('NOT') && toks[i + 1]?.v?.toUpperCase?.() === 'IN' && ++i;
    if (eatWord('IN')) {
      need('(');
      const list = [];
      do list.push(primary());
      while (eat(','));
      need(')');
      const e = { k: 'in', l, list };
      return not ? { k: 'not', e } : e;
    }
    if (eatWord('BETWEEN')) {
      const lo = primary();
      if (!eatWord('AND')) bad('expected AND');
      return { k: 'and', l: { k: 'cmp', op: '>=', l, r: lo }, r: { k: 'cmp', op: '<=', l, r: primary() } };
    }
    return l;
  };
  const not = () => (eatWord('NOT') ? { k: 'not', e: not() } : compare());
  const and = () => {
    let l = not();
    while (eatWord('AND')) l = { k: 'and', l, r: not() };
    return l;
  };
  function expr() {
    let l = and();
    while (eatWord('OR')) l = { k: 'or', l, r: and() };
    return l;
  }

  if (!eatWord('SELECT')) bad('a query starts with SELECT');
  const q = { value: false, columns: [], where: null, order: [], offset: 0, limit: Infinity };
  eatWord('DISTINCT') && (q.distinct = true);
  if (eatWord('TOP')) q.limit = primary().v;
  if (eatWord('VALUE')) q.value = true;
  do {
    const e = expr();
    const as = eatWord('AS') ? toks[i++].v : null;
    q.columns.push({ e, name: as ?? e.path?.at(-1) ?? `$${q.columns.length + 1}` });
  } while (eat(','));
  if (!eatWord('FROM')) bad('expected FROM');
  alias = toks[i++]?.v ?? bad('a name is missing after FROM');
  if (eatWord('AS')) alias = toks[i++].v;
  else if (toks[i]?.t === 'word' && !/^(WHERE|ORDER|OFFSET|GROUP|JOIN)$/i.test(toks[i].v)) alias = toks[i++].v;
  if (eatWord('WHERE')) q.where = expr();
  if (eatWord('ORDER')) {
    eatWord('BY') || bad('expected BY');
    do {
      const e = primary();
      const desc = Boolean(eatWord('DESC'));
      if (!desc) eatWord('ASC');
      q.order.push({ e, desc });
    } while (eat(','));
  }
  if (eatWord('OFFSET')) {
    q.offset = primary().v;
    eatWord('LIMIT') || bad('OFFSET needs LIMIT');
    q.limit = primary().v;
  }
  if (i < toks.length) bad('unexpected text');
  const lost = paths.find((p) => p[0] !== alias);
  if (lost) throw new ErrorResponse(400, `Identifier '${lost[0]}' could not be resolved. Every property starts with the name after FROM: ${alias}.${lost.at(-1)}`);
  q.alias = alias;
  return q;
}

function evaluate(e, doc) {
  const go = (x) => evaluate(x, doc);
  switch (e.k) {
    case 'lit':
      return e.v;
    case 'star':
      return doc;
    case 'path':
      return e.path.slice(1).reduce((o, k) => o?.[k], doc);
    case 'call':
      return FUNCTIONS[e.fn](...e.args.map(go));
    case 'and':
      return go(e.l) === true && go(e.r) === true;
    case 'or':
      return go(e.l) === true || go(e.r) === true;
    case 'not':
      return go(e.e) === false;
    case 'in': {
      const v = go(e.l);
      return e.list.some((x) => go(x) === v);
    }
    case 'cmp': {
      const [a, b] = [go(e.l), go(e.r)];
      if (a === undefined || b === undefined) return undefined;
      if (e.op === '=') return JSON.stringify(a) === JSON.stringify(b);
      if (e.op === '!=') return JSON.stringify(a) !== JSON.stringify(b);
      if (typeof a !== typeof b) return undefined;
      return e.op === '<' ? a < b : e.op === '<=' ? a <= b : e.op === '>' ? a > b : a >= b;
    }
    default:
      throw new ErrorResponse(400, 'This lab’s Cosmos DB can’t do that here.');
  }
}

/** The partition key value a WHERE pins down with an equality at its top level, as { value }, or null. */
function pinned(e, path, alias) {
  if (!e) return null;
  if (e.k === 'and') return pinned(e.l, path, alias) ?? pinned(e.r, path, alias);
  if (e.k !== 'cmp' || e.op !== '=') return null;
  const same = (x) => x.k === 'path' && x.path[0] === alias && `/${x.path.slice(1).join('/')}` === path;
  if (same(e.l) && e.r.k === 'lit') return { value: e.r.v };
  if (same(e.r) && e.l.k === 'lit') return { value: e.l.v };
  return null;
}

/** `now()` in ms and `sleep(ms)` drive the request-unit budget and the client's retries. */
export function createCosmos({ now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  /** `retries`: how often the client repeats a 429 by itself (the real one: 9). */
  function container(id, { partitionKey, partitions = 1, throughput = Infinity, retries = 9 }) {
    const docs = new Map();
    const log = [];
    const used = Array.from({ length: partitions }, () => ({ second: -1, ru: 0 }));
    const share = throughput / partitions;
    const key = (id, pk) => JSON.stringify([pk ?? null, id]);
    const physical = (pk) => hash(pk ?? null) % partitions;

    /** Takes the charge from the partitions' budget, or says 429. One partition has only its share. */
    async function spend(op, targets, charge) {
      for (let tries = 0; ; tries++) {
        const second = Math.floor(now() / 1000);
        const slots = targets.map((p) => used[p]);
        for (const s of slots) if (s.second !== second) Object.assign(s, { second, ru: 0 });
        // Azure lets the request that crosses the line through and refuses the next one.
        if (slots.every((s) => s.ru < share)) {
          for (const s of slots) s.ru += charge / targets.length;
          log.push({ op, partitions: targets, charge: round(charge), at: now() });
          return;
        }
        const retryAfterInMs = 1000 - (now() % 1000);
        log.push({ op, partitions: targets, charge: 0, throttled: true, at: now() });
        if (tries >= retries)
          throw new ErrorResponse(429, 'Request rate is large. More Request Units may be needed, so no changes were made.', { retryAfterInMs, substatus: 3200 });
        await sleep(retryAfterInMs);
      }
    }
    const store = (doc, pk) => {
      const saved = { ...structuredClone(doc), _etag: `"${randomUUID()}"`, _ts: Math.floor(now() / 1000) };
      docs.set(key(doc.id, pk), { doc: saved, pk });
      return saved;
    };
    const response = (statusCode, resource, requestCharge) => ({ statusCode, resource: resource && structuredClone(resource), etag: resource?._etag, requestCharge: round(requestCharge) });
    const conflictFree = (found, options) => {
      const c = options?.accessCondition;
      if (!c) return;
      if (c.type === 'IfMatch' && c.condition !== '*' && c.condition !== found?._etag)
        throw new ErrorResponse(412, 'Operation cannot be performed because one of the specified precondition is not met.');
    };
    const check = (doc) => {
      if (!doc || typeof doc !== 'object') throw new ErrorResponse(400, 'The item must be an object.');
      if (doc.id !== undefined && (typeof doc.id !== 'string' || !doc.id)) throw new ErrorResponse(400, 'The input content is invalid because the required property "id" is not a string.');
    };
    const WRITE = 5.5;

    const items = {
      async create(doc) {
        check(doc);
        const d = { id: randomUUID(), ...doc };
        const pk = at(d, partitionKey);
        const charge = WRITE * kb(d);
        await spend('create', [physical(pk)], charge);
        if (docs.has(key(d.id, pk))) throw new ErrorResponse(409, 'Entity with the specified id already exists in the system.');
        return response(201, store(d, pk), charge);
      },
      async upsert(doc, options) {
        check(doc);
        const d = { id: randomUUID(), ...doc };
        const pk = at(d, partitionKey);
        const found = docs.get(key(d.id, pk));
        const charge = (found ? 2 * WRITE : WRITE) * kb(d);
        await spend('upsert', [physical(pk)], charge);
        if (found) conflictFree(found.doc, options);
        return response(found ? 200 : 201, store(d, pk), charge);
      },
      query(query, options = {}) {
        const spec = typeof query === 'string' ? { query, parameters: [] } : { parameters: [], ...query };
        const q = parse(spec.query, spec.parameters);
        const pin = options.partitionKey !== undefined ? { value: [options.partitionKey].flat()[0] } : pinned(q.where, partitionKey, q.alias);
        const targets = pin ? [physical(pin.value)] : used.map((_, i) => i);
        let rows = null;
        let from = 0;
        const page = options.maxItemCount && options.maxItemCount > 0 ? options.maxItemCount : 100;
        if (options.continuationToken) from = Number(JSON.parse(options.continuationToken).at);

        function select() {
          const same = (a) => !pin || JSON.stringify(a ?? null) === JSON.stringify(pin.value ?? null);
          let list = [...docs.values()].filter((x) => same(x.pk)).map((x) => x.doc).filter((d) => !q.where || evaluate(q.where, d) === true);
          for (const { e, desc } of [...q.order].reverse())
            list = list.toSorted((a, b) => {
              const [x, y] = [evaluate(e, a), evaluate(e, b)];
              return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1);
            });
          const aggregate = q.columns.some((c) => c.e.k === 'agg');
          if (!aggregate) list = list.slice(q.offset, q.offset + q.limit);
          const matched = list.length;
          const agg = ({ fn, arg }) => {
            const v = list.map((d) => evaluate(arg, d)).filter((x) => x !== undefined);
            if (fn === 'COUNT') return v.length;
            if (fn === 'MIN') return v.reduce((a, b) => (b < a ? b : a), v[0]);
            if (fn === 'MAX') return v.reduce((a, b) => (b > a ? b : a), v[0]);
            const sum = v.reduce((a, b) => a + b, 0);
            return fn === 'SUM' ? sum : sum / v.length;
          };
          const row = (d) => {
            const of = (e) => (e.k === 'agg' ? agg(e) : evaluate(e, d));
            const only = q.columns[0].e;
            if (q.value || only.k === 'star') return of(only);
            return Object.fromEntries(q.columns.map((c) => [c.name, of(c.e)]).filter(([, v]) => v !== undefined));
          };
          let out = aggregate ? [row({})] : list.map(row);
          if (q.distinct) out = [...new Map(out.map((r) => [JSON.stringify(r), r])).values()];
          return { out: structuredClone(out), matched };
        }
        const chargeOf = (list, first, matched) =>
          (first ? 2.5 * targets.length : 0) + list.reduce((n, d) => n + 0.05 + 0.3 * (Buffer.byteLength(JSON.stringify(d ?? null)) / 1024), 0) + (first ? 0.02 * matched : 0);
        const iterator = {
          hasMoreResults: () => rows === null || from < rows.out.length,
          async fetchNext() {
            const first = rows === null;
            rows ??= select();
            const list = rows.out.slice(from, from + page);
            const charge = chargeOf(list, first, rows.matched);
            await spend('query', targets, charge);
            from += list.length;
            const more = from < rows.out.length;
            return { resources: list, requestCharge: round(charge), hasMoreResults: more, continuationToken: more ? JSON.stringify({ at: from }) : undefined };
          },
          async fetchAll() {
            const resources = [];
            let requestCharge = 0;
            do {
              const r = await iterator.fetchNext();
              resources.push(...r.resources);
              requestCharge += r.requestCharge;
            } while (iterator.hasMoreResults());
            return { resources, requestCharge: round(requestCharge) };
          },
          async *getAsyncIterator() {
            do yield await iterator.fetchNext();
            while (iterator.hasMoreResults());
          },
        };
        return iterator;
      },
      readAll: (options) => items.query('SELECT * FROM c', options),
    };

    const api = {
      id,
      items,
      item(id, pk) {
        const home = [physical(pk)];
        const find = () => docs.get(key(id, pk))?.doc;
        const missing = () => new ErrorResponse(404, 'Entity with the specified id does not exist in the system.');
        return {
          id,
          async read() {
            const doc = find();
            const charge = doc ? kb(doc) : 1;
            await spend('read', home, charge);
            // Like the real client: a missing item is an answer, not an exception.
            return doc ? response(200, doc, charge) : { statusCode: 404, resource: undefined, etag: undefined, requestCharge: 1 };
          },
          async replace(doc, options) {
            check(doc);
            const charge = 2 * WRITE * kb(doc);
            await spend('replace', home, charge);
            const found = find();
            if (!found) throw missing();
            conflictFree(found, options);
            if (doc.id !== id) throw new ErrorResponse(400, 'The id of an item can’t be changed.');
            if (JSON.stringify(at(doc, partitionKey) ?? null) !== JSON.stringify(pk ?? null)) throw new ErrorResponse(400, 'The partition key of an item can’t be changed.');
            return response(200, store(doc, pk), charge);
          },
          async patch(body, options) {
            const operations = Array.isArray(body) ? body : body.operations;
            const found = find();
            const charge = 2 * WRITE * kb(found ?? {});
            await spend('patch', home, charge);
            if (!found) throw missing();
            conflictFree(found, options);
            const next = structuredClone(found);
            for (const { op, path, value } of operations) {
              const parts = path.split('/').filter(Boolean);
              const last = parts.pop();
              const parent = parts.reduce((o, k) => o?.[k], next);
              if (!parent) throw new ErrorResponse(400, `The path ${path} does not exist.`);
              if (op === 'remove') delete parent[last];
              else if (op === 'incr') parent[last] = (parent[last] ?? 0) + value;
              else if (Array.isArray(parent) && last === '-') parent.push(value);
              else parent[last] = value;
            }
            return response(200, store(next, pk), charge);
          },
          async delete(options) {
            const found = find();
            const charge = 2 * WRITE * kb(found ?? {});
            await spend('delete', home, charge);
            if (!found) throw missing();
            conflictFree(found, options);
            docs.delete(key(id, pk));
            return response(204, undefined, charge);
          },
        };
      },
      /** The lab's own: every request so far, `{ op, partitions, charge, throttled }`, and the items. */
      lab: { log, all: () => [...docs.values()].map((x) => structuredClone(x.doc)), physical, clearLog: () => log.splice(0) },
    };
    return api;
  }
  return { container };
}
