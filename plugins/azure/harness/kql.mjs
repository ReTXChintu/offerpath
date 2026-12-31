// A small reader and runner for KQL (the Kusto Query Language of Application
// Insights and Log Analytics), enough for the monitoring lesson. It runs a
// query on plain rows:
//
//   runKql('requests | where success == false | summarize n = count() by name', { requests: rows }, { now })
//   → [{ name: 'POST /files', n: 3 }]
//
// Operators: where, project, project-away, extend, summarize … by, order/sort by, top,
// take/limit, count, distinct, join (inner, innerunique, leftouter, leftanti), and
// let with a scalar or a table. Everything else is an error that says so.
export class KqlError extends Error {
  constructor(message, line) {
    super(message);
    this.name = 'KqlError';
    this.line = line;
  }
}

const UNITS = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000, ms: 1 };

function tokenize(text) {
  const out = [];
  const re = /(\s+|\/\/[^\n]*)|(@?"(?:[^"\\]|\\.)*"|@?'(?:[^'\\]|\\.)*')|(\d+(?:\.\d+)?)(ms|d|h|m|s)?\b|(in~(?=\s*\()|[A-Za-z_$][\w$]*(?:-(?:away|keep|rename|reorder|expand)\b)?)|(\.\.|==|=~|!=|!~|<=|>=|!(?=[a-z])|[|=<>(),.;[\]+\-*/%{}:])/gy;
  let at = 0;
  let line = 1;
  for (let m; at < text.length && (m = re.exec(text)); at = re.lastIndex) {
    const tok = { line };
    line += m[0].split('\n').length - 1;
    if (m[1]) continue;
    if (m[2]) out.push({ ...tok, t: 'str', v: m[2].startsWith('@') ? m[2].slice(2, -1) : m[2].slice(1, -1).replace(/\\(.)/g, '$1') });
    else if (m[3]) out.push(m[4] ? { ...tok, t: 'span', v: Number(m[3]) * UNITS[m[4]], text: m[0] } : { ...tok, t: 'num', v: Number(m[3]), real: m[3].includes('.') });
    else if (m[5]) out.push({ ...tok, t: 'id', v: m[5] });
    else out.push({ ...tok, t: 'op', v: m[6] });
  }
  if (at < text.length) throw new KqlError(`"${text.slice(at, at + 8).split('\n')[0]}" does not belong in a query.`, line);
  return out;
}

const time = (v) => (v instanceof Date ? v.getTime() : typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v) ? Date.parse(v) : v);
const isTime = (v) => v instanceof Date || (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v));
const text = (v) => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v));
const equal = (a, b) => (isTime(a) || isTime(b) ? time(a) === time(b) : typeof a === 'boolean' || typeof b === 'boolean' ? text(a).toLowerCase() === text(b).toLowerCase() : a === b);
const low = (v) => text(v).toLowerCase();
const word = (a, b) => new RegExp(`(^|[^a-z0-9])${low(b).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(low(a));

const STRING_OPS = {
  has: word,
  contains: (a, b) => low(a).includes(low(b)),
  startswith: (a, b) => low(a).startsWith(low(b)),
  endswith: (a, b) => low(a).endsWith(low(b)),
  contains_cs: (a, b) => text(a).includes(text(b)),
  startswith_cs: (a, b) => text(a).startsWith(text(b)),
};
const SCALARS = {
  bin: (v, size) => {
    const n = Math.floor(time(v) / size) * size;
    return isTime(v) ? new Date(n) : n;
  },
  round: (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d,
  iff: (c, a, b) => (c ? a : b),
  iif: (c, a, b) => (c ? a : b),
  not: (v) => v !== true,
  case: (...a) => {
    for (let k = 0; k + 1 < a.length; k += 2) if (a[k] === true) return a[k + 1];
    return a.at(-1);
  },
  tostring: text,
  toint: (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null),
  tolong: (v) => SCALARS.toint(v),
  todouble: (v) => (Number.isFinite(Number(v)) ? Number(v) : null),
  toreal: (v) => SCALARS.todouble(v),
  tobool: (v) => low(v) === 'true' || v === 1,
  tolower: low,
  toupper: (v) => text(v).toUpperCase(),
  strcat: (...a) => a.map(text).join(''),
  strlen: (v) => text(v).length,
  isempty: (v) => text(v) === '',
  isnotempty: (v) => text(v) !== '',
  isnull: (v) => v === null || v === undefined,
  isnotnull: (v) => v !== null && v !== undefined,
  datetime: (v) => new Date(v),
  todatetime: (v) => new Date(v),
  coalesce: (...a) => a.find((v) => v !== null && v !== undefined),
  parse_json: (v) => (typeof v === 'string' ? JSON.parse(v) : v),
};
const percentile = (values, p) => {
  const v = values.toSorted((a, b) => a - b);
  // Nearest rank, as Kusto does for small sets.
  return v.length ? v[Math.min(v.length - 1, Math.max(0, Math.ceil((p / 100) * v.length) - 1))] : null;
};
const numbers = (list) => list.filter((v) => typeof v === 'number');
const AGGREGATES = {
  count: (rows) => rows.length,
  countif: (rows, c) => rows.filter((r) => c(r) === true).length,
  sum: (rows, e) => numbers(rows.map(e)).reduce((a, b) => a + b, 0),
  sumif: (rows, e, c) => numbers(rows.filter((r) => c(r) === true).map(e)).reduce((a, b) => a + b, 0),
  avg: (rows, e) => {
    const v = numbers(rows.map(e));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  },
  min: (rows, e) => rows.map(e).reduce((a, b) => (a === undefined || time(b) < time(a) ? b : a), undefined),
  max: (rows, e) => rows.map(e).reduce((a, b) => (a === undefined || time(b) > time(a) ? b : a), undefined),
  percentile: (rows, e, p) => percentile(numbers(rows.map(e)), p(rows[0] ?? {})),
  dcount: (rows, e) => new Set(rows.map((r) => text(e(r)))).size,
  dcountif: (rows, e, c) => new Set(rows.filter((r) => c(r) === true).map((r) => text(e(r)))).size,
  make_set: (rows, e) => [...new Map(rows.map((r) => [text(e(r)), e(r)])).values()],
  any: (rows, e) => (rows.length ? e(rows[0]) : null),
  take_any: (rows, e) => (rows.length ? e(rows[0]) : null),
};
/** Application Insights stores these as real numbers, also when a row holds 80. */
const REAL_COLUMNS = new Set(['duration', 'value']);
const KNOWN_OPERATORS = ['where', 'filter', 'project', 'project-away', 'extend', 'summarize', 'order', 'sort', 'top', 'take', 'limit', 'count', 'distinct', 'join', 'render'];

/** Runs `query` on `tables` (`{ name: rows }`). Throws KqlError with a line. */
export function runKql(query, tables, { now = Date.now() } = {}) {
  const toks = tokenize(String(query ?? ''));
  let i = 0;
  const vars = new Map();
  const line = () => toks[Math.min(i, toks.length - 1)]?.line ?? 1;
  const bad = (message) => {
    throw new KqlError(message, line());
  };
  const op = (v, k = 0) => toks[i + k]?.t === 'op' && toks[i + k].v === v;
  const id = (v, k = 0) => toks[i + k]?.t === 'id' && toks[i + k].v === v;
  const eat = (v) => (op(v) ? toks[i++] : null);
  const eatId = (v) => (id(v) ? toks[i++] : null);
  const need = (v) => eat(v) ?? bad(`A "${v}" is missing${toks[i] ? ` before "${toks[i].text ?? toks[i].v}"` : ' at the end'}.`);

  /** Every expression becomes (row) => value; `name` is what a column made of it is called. */
  let columns = null;
  const named = (fn, name) => Object.assign(fn, { auto: name });
  /** Marks an expression whose values are real numbers: 7 / 2 is 3 in KQL, 7.0 / 2 is 3.5. */
  const real = (fn, is = true) => Object.assign(fn, { real: Boolean(is) });
  function primary() {
    const tok = toks[i++];
    if (!tok) bad('The query ends too early.');
    if (tok.t === 'num' || tok.t === 'str' || tok.t === 'span') return real(() => tok.v, tok.real);
    if (tok.t === 'op' && tok.v === '(') {
      const e = expression();
      need(')');
      return e;
    }
    if (tok.t === 'op' && tok.v === '-') {
      const e = primary();
      return (r) => -e(r);
    }
    if (tok.t !== 'id') {
      i--;
      bad(`"${tok.v}" is not expected here.`);
    }
    if (tok.v === 'true') return () => true;
    if (tok.v === 'false') return () => false;
    let e;
    if (eat('(')) {
      if (tok.v === 'datetime' && !toks[i]?.t.startsWith('str')) {
        let raw = '';
        while (!op(')')) raw += toks[i].text ?? toks[i].v, i++;
        i++;
        return () => new Date(raw);
      }
      const args = [];
      if (!eat(')')) {
        do args.push(expression());
        while (eat(','));
        need(')');
      }
      if (tok.v === 'now') return () => new Date(now);
      if (tok.v === 'ago') return (r) => new Date(now - args[0](r));
      if (AGGREGATES[tok.v]) {
        const p = tok.v === 'percentile' ? `_${args[1]?.({})}` : '';
        const agg = named(() => {
          throw new KqlError(`${tok.v}() counts over many rows: it belongs in summarize.`, tok.line);
        }, `${tok.v}_${args[0]?.auto ?? ''}${p}`);
        agg.aggregate = (rows) => AGGREGATES[tok.v](rows, ...args);
        return real(agg, ['avg', 'percentile'].includes(tok.v) || args[0]?.real);
      }
      const fn = SCALARS[tok.v];
      if (!fn) throw new KqlError(`This lab's KQL has no function "${tok.v}".`, tok.line);
      e = real(named((r) => fn(...args.map((a) => a(r))), args[0]?.auto), ['todouble', 'toreal'].includes(tok.v) || (!['toint', 'tolong'].includes(tok.v) && args.some((a) => a.real)));
      // round(100.0 * countif(…) / count(), 1): a function of aggregates is one too.
      if (args.some((a) => a.aggregate)) e.aggregate = (rows) => fn(...args.map((a) => (a.aggregate ? a.aggregate(rows) : a(rows[0] ?? {}))));
    } else if (vars.has(tok.v) && !Array.isArray(vars.get(tok.v))) {
      const v = vars.get(tok.v);
      return () => v;
    } else {
      if (columns && !columns.has(tok.v)) throw new KqlError(`There is no column "${tok.v}" here. Columns: ${[...columns].join(', ')}.`, tok.line);
      e = real(named((r) => r[tok.v], tok.v), REAL_COLUMNS.has(tok.v));
    }
    for (;;) {
      if (op('.') && toks[i + 1]?.t === 'id') {
        const key = toks[i + 1].v;
        i += 2;
        const from = e;
        e = named((r) => from(r)?.[key], `${from.auto}_${key}`);
      } else if (eat('[')) {
        const key = primary();
        need(']');
        const from = e;
        e = named((r) => from(r)?.[key(r)], `${from.auto}_${key({})}`);
      } else return e;
    }
  }
  /** Wraps a two-sided operation; aggregates inside it stay aggregates. */
  function combine(l, r, fn, name) {
    const out = real(named((row) => fn(l(row), r(row)), name), l.real || r.real);
    if (l.aggregate || r.aggregate) out.aggregate = (rows) => fn(l.aggregate ? l.aggregate(rows) : l(rows[0] ?? {}), r.aggregate ? r.aggregate(rows) : r(rows[0] ?? {}));
    return out;
  }
  function product() {
    let l = primary();
    for (;;) {
      if (eat('*')) l = combine(l, primary(), (a, b) => a * b);
      else if (eat('/')) {
        const by = primary();
        const whole = !l.real && !by.real;
        l = combine(l, by, (a, b) => (whole && Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b));
      }
      else if (eat('%')) l = combine(l, primary(), (a, b) => a % b);
      else return l;
    }
  }
  function sum() {
    let l = product();
    for (;;) {
      if (eat('+')) l = combine(l, product(), (a, b) => (isTime(a) ? new Date(time(a) + b) : a + b));
      else if (eat('-')) l = combine(l, product(), (a, b) => (isTime(a) ? (isTime(b) ? time(a) - time(b) : new Date(time(a) - b)) : a - b));
      else return l;
    }
  }
  const list = () => {
    need('(');
    const out = [];
    do out.push(expression());
    while (eat(','));
    need(')');
    return out;
  };
  function comparison() {
    const l = sum();
    const order = { '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };
    if (eat('==')) return combine(l, sum(), equal);
    if (eat('!=')) return combine(l, sum(), (a, b) => !equal(a, b));
    if (eat('=~')) return combine(l, sum(), (a, b) => low(a) === low(b));
    if (eat('!~')) return combine(l, sum(), (a, b) => low(a) !== low(b));
    for (const o of ['<=', '>=', '<', '>']) if (eat(o)) return combine(l, sum(), (a, b) => (a === null || a === undefined ? false : order[o](time(a), time(b))));
    if (op('=')) bad('One "=" gives a name; to compare, write "==".');
    const no = op('!') && toks[i + 1]?.t === 'id' ? Boolean(++i) : false;
    const flip = (fn) => (no ? (r) => !fn(r) : fn);
    const tok = toks[i];
    if (tok?.t === 'id') {
      const among = { in: equal, 'in~': (a, b) => low(a) === low(b), has_any: word }[tok.v];
      if (among) {
        i++;
        const values = list();
        return flip((r) => values.some((v) => among(l(r), v(r))));
      }
      if (tok.v === 'between') {
        i++;
        need('(');
        const lo = sum();
        need('..');
        const hi = sum();
        need(')');
        return flip((r) => time(l(r)) >= time(lo(r)) && time(l(r)) <= time(hi(r)));
      }
      if (STRING_OPS[tok.v]) {
        i++;
        const r2 = sum();
        return flip((r) => STRING_OPS[tok.v](l(r), r2(r)));
      }
    }
    return l;
  }
  function conjunction() {
    let l = comparison();
    while (eatId('and')) l = combine(l, comparison(), (a, b) => a === true && b === true);
    return l;
  }
  function expression() {
    let l = conjunction();
    while (eatId('or')) l = combine(l, conjunction(), (a, b) => a === true || b === true);
    return l;
  }
  /** `name = expression` or an expression with its automatic name. */
  function column(n) {
    if (toks[i]?.t === 'id' && op('=', 1)) {
      const name = toks[i].v;
      i += 2;
      return { name, e: expression() };
    }
    const e = expression();
    return { name: e.auto ?? `Column${n + 1}`, e };
  }
  const columnList = () => {
    const out = [];
    do out.push(column(out.length));
    while (eat(','));
    return out;
  };
  const names = () => {
    const out = [];
    do out.push(toks[i++]?.v);
    while (eat(','));
    return out;
  };
  const columnsOf = (rows, known) => new Set([...(known ?? []), ...rows.flatMap((r) => Object.keys(r))]);

  function pipeline() {
    const start = toks[i++];
    if (start?.t !== 'id') {
      i--;
      bad('A query starts with a table, such as requests.');
    }
    let rows = Array.isArray(vars.get(start.v)) ? vars.get(start.v) : tables[start.v];
    if (!rows) throw new KqlError(`There is no table "${start.v}". Tables here: ${Object.keys(tables).join(', ')}.`, start.line);
    let known = columnsOf(rows);
    while (eat('|')) {
      const tok = toks[i++];
      const name = tok?.v;
      columns = known;
      if (name === 'where' || name === 'filter') {
        const e = expression();
        rows = rows.filter((r) => e(r) === true);
      } else if (name === 'project' || name === 'extend') {
        const list = columnList();
        rows = rows.map((r) => ({ ...(name === 'extend' ? r : {}), ...Object.fromEntries(list.map((c) => [c.name, c.e(r) ?? null])) }));
        known = new Set([...(name === 'extend' ? known : []), ...list.map((c) => c.name)]);
      } else if (name === 'project-away') {
        const gone = names();
        rows = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !gone.includes(k))));
        known = new Set([...known].filter((k) => !gone.includes(k)));
      } else if (name === 'summarize') {
        const aggs = id('by') ? [] : columnList();
        const by = eatId('by') ? columnList() : [];
        for (const a of aggs) if (!a.e.aggregate) throw new KqlError(`"${a.name}" is not an aggregate. In summarize, use count(), avg(), percentile()… or put it after "by".`, tok.line);
        const groups = new Map();
        for (const r of rows) {
          const key = by.map((b) => b.e(r) ?? null);
          const k = JSON.stringify(key);
          if (!groups.has(k)) groups.set(k, { key, rows: [] });
          groups.get(k).rows.push(r);
        }
        if (!by.length && !groups.size) groups.set('', { key: [], rows: [] });
        rows = [...groups.values()].map((g) => ({
          ...Object.fromEntries(by.map((b, k) => [b.name, g.key[k]])),
          ...Object.fromEntries(aggs.map((a) => [a.name, a.e.aggregate(g.rows)])),
        }));
        known = new Set([...by, ...aggs].map((c) => c.name));
      } else if (name === 'order' || name === 'sort' || name === 'top') {
        let limit = Infinity;
        if (name === 'top') limit = primary()({});
        if (!eatId('by')) bad(`"${name}" needs "by" and a column.`);
        const keys = [];
        do {
          const e = expression();
          const asc = Boolean(eatId('asc'));
          if (!asc) eatId('desc');
          if (eatId('nulls')) i++;
          keys.push({ e, asc });
        } while (eat(','));
        rows = rows
          .toSorted((a, b) => {
            for (const { e, asc } of keys) {
              const [x, y] = [time(e(a)), time(e(b))];
              if (x === y) continue;
              return (x === null || x === undefined ? 1 : y === null || y === undefined ? -1 : x < y ? -1 : 1) * (asc ? 1 : -1);
            }
            return 0;
          })
          .slice(0, limit);
      } else if (name === 'take' || name === 'limit') {
        rows = rows.slice(0, primary()({}));
      } else if (name === 'count') {
        rows = [{ Count: rows.length }];
        known = new Set(['Count']);
      } else if (name === 'distinct') {
        const list = columnList();
        rows = [...new Map(rows.map((r) => Object.fromEntries(list.map((c) => [c.name, c.e(r) ?? null]))).map((r) => [JSON.stringify(r), r])).values()];
        known = new Set(list.map((c) => c.name));
      } else if (name === 'join') {
        let kind = 'innerunique';
        if (eatId('kind')) {
          need('=');
          kind = toks[i++]?.v;
        }
        if (!['inner', 'innerunique', 'leftouter', 'leftanti', 'leftsemi'].includes(kind)) bad(`This lab's KQL has no join kind "${kind}".`);
        need('(');
        const right = pipeline();
        need(')');
        if (!eatId('on')) bad('join needs "on" and the column both sides share.');
        const on = [];
        do {
          if (toks[i]?.v === '$left') {
            on.push([toks[i + 2]?.v, toks[i + 6]?.v]);
            i += 7;
          } else {
            const c = toks[i++]?.v;
            on.push([c, c]);
          }
        } while (eat(','));
        for (const [l, r] of on) {
          if (!known.has(l)) bad(`The left side of the join has no column "${l}".`);
          if (!right.known.has(r)) bad(`The right side of the join has no column "${r}".`);
        }
        let left = rows;
        const keyOf = (r, side) => JSON.stringify(on.map((c) => text(r[c[side]])));
        if (kind === 'innerunique') left = [...new Map(rows.toReversed().map((r) => [keyOf(r, 0), r])).values()].reverse();
        const index = new Map();
        for (const r of right.rows) index.set(keyOf(r, 1), [...(index.get(keyOf(r, 1)) ?? []), r]);
        const rename = (k) => (known.has(k) ? `${k}1` : k);
        const rightColumns = [...right.known];
        const blank = Object.fromEntries(rightColumns.map((k) => [rename(k), null]));
        const add = (r) => Object.fromEntries(rightColumns.map((k) => [rename(k), r[k] ?? null]));
        if (kind === 'leftanti' || kind === 'leftsemi') rows = left.filter((l) => index.has(keyOf(l, 0)) === (kind === 'leftsemi'));
        else {
          rows = left.flatMap((l) => index.get(keyOf(l, 0))?.map((r) => ({ ...l, ...add(r) })) ?? (kind === 'leftouter' ? [{ ...l, ...blank }] : []));
          known = new Set([...known, ...rightColumns.map(rename)]);
        }
      } else if (name === 'render') {
        while (toks[i] && !op('|') && !op(';')) i++;
      } else {
        throw new KqlError(`"${name ?? ''}" is not an operator this lab knows. It has ${KNOWN_OPERATORS.join(', ')}.`, tok?.line ?? line());
      }
      columns = null;
    }
    return { rows, known };
  }

  if (!toks.length) throw new KqlError('The query is empty.', 1);
  while (eatId('let')) {
    const name = toks[i++]?.v;
    need('=');
    const table = toks[i]?.t === 'id' && (tables[toks[i].v] || Array.isArray(vars.get(toks[i].v))) && !op('(', 1);
    vars.set(name, table ? pipeline().rows : expression()({}));
    need(';');
  }
  const { rows } = pipeline();
  eat(';');
  if (toks[i]) bad(`"${toks[i].text ?? toks[i].v}" is not expected here. Is a "|" missing before it?`);
  return rows;
}
