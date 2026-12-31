// Small stores for the Authentication lessons. SQL lessons use the real SQLite
// inside Node (`ctx.sqlite()`); this is a model of one MongoDB collection with
// the query operators that matter for operator injection.
const OPERATORS = {
  $eq: (v, x) => v === x,
  $ne: (v, x) => v !== x,
  $gt: (v, x) => v > x,
  $gte: (v, x) => v >= x,
  $lt: (v, x) => v < x,
  $lte: (v, x) => v <= x,
  $in: (v, x) => x.includes(v),
  $nin: (v, x) => !x.includes(v),
  $exists: (v, x) => (v !== undefined) === Boolean(x),
  $regex: (v, x) => typeof v === 'string' && new RegExp(x).test(v),
};

function matches(doc, query) {
  return Object.entries(query).every(([key, want]) => {
    if (want === undefined) return doc[key] === undefined || doc[key] === null;
    if (key === '$or') return want.some((q) => matches(doc, q));
    if (key.startsWith('$')) throw new Error(`unknown top level operator: ${key}`);
    if (want && typeof want === 'object' && !(want instanceof Date) && Object.keys(want).some((k) => k.startsWith('$')))
      return Object.entries(want).every(([op, x]) => {
        if (!OPERATORS[op]) throw new Error(`unknown operator: ${op}`);
        return OPERATORS[op](doc[key], x);
      });
    return doc[key] === want;
  });
}

export function createCollection(docs) {
  const queries = [];
  const find = (query = {}) => {
    queries.push(structuredClone(query));
    return structuredClone(docs.filter((d) => matches(d, query)));
  };
  return {
    queries,
    find: (query) => ({ toArray: async () => find(query) }),
    findOne: async (query) => find(query)[0] ?? null,
  };
}

/**
 * The table of refresh tokens, as the lessons use it: rows of
 * `{ hash, family, userId, expiresAt }`. `markUsed` is one atomic step, like
 * `UPDATE … SET used = true WHERE hash = $1 AND NOT used`: only one of two
 * parallel callers gets `true`.
 */
export function createRefreshStore() {
  const rows = [];
  const pause = () => new Promise((resolve) => setImmediate(resolve));
  return {
    rows,
    async insert(row) {
      await pause();
      rows.push({ used: false, revoked: false, ...row });
    },
    async find(hash) {
      await pause();
      const row = rows.find((r) => r.hash === hash);
      return row ? { ...row } : null;
    },
    async markUsed(hash) {
      await pause();
      const row = rows.find((r) => r.hash === hash && !r.used);
      if (!row) return false;
      row.used = true;
      return true;
    },
    async revokeFamily(family) {
      await pause();
      for (const r of rows) if (r.family === family) r.revoked = true;
    },
  };
}
