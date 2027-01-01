// The lab's vector store: an array and a loop. It is what pgvector or a hosted
// store gives you, without the index: rows with a vector, a search by vector
// or by keywords, and a filter (`where`) that is applied before the best k are
// chosen. Results are copies without the vector, best first, with a `score`.
import { wordsOf } from './embed.mjs';

const clone = (v) => structuredClone(v);
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);

/** `{ tenantId: ['acme', 'public'], audience: 'customer' }`: every field must match; a list means "one of". */
const matches = (row, where) =>
  Object.entries(where ?? {}).every(([key, want]) => (Array.isArray(want) ? want.includes(row[key]) : row[key] === want));

export function createStore() {
  const rows = new Map();
  const store = {
    /** What was asked, for the checks: `{ type, k, where, returned }`. */
    searches: [],
    writes: [],
    async upsert(list) {
      for (const row of list) {
        if (typeof row?.id !== 'string' || !row.id) throw new Error('store.upsert: every row needs an id (a text).');
        rows.set(row.id, clone(row));
      }
      store.writes.push({ upsert: list.map((r) => r.id) });
    },
    async remove(ids) {
      for (const id of ids) rows.delete(id);
      if (ids.length) store.writes.push({ remove: [...ids] });
    },
    async list(where) {
      return [...rows.values()].filter((r) => matches(r, where)).map(clone);
    },
    async vectorSearch(vector, { k = 5, where } = {}) {
      if (!Array.isArray(vector)) throw new Error('store.vectorSearch: the first argument must be a vector (a list of numbers).');
      return found('vector', where, k, (r) => dot(vector, r.vector ?? []));
    },
    /** BM25: rare words count more, repeated words less and less, long texts are not favoured. */
    async keywordSearch(text, { k = 5, where } = {}) {
      const all = [...rows.values()].map((r) => wordsOf(r.text));
      const average = all.reduce((n, w) => n + w.length, 0) / (all.length || 1);
      const query = [...new Set(wordsOf(text))];
      const rarity = Object.fromEntries(
        query.map((q) => {
          const n = all.filter((w) => w.includes(q)).length;
          return [q, Math.log(1 + (all.length - n + 0.5) / (n + 0.5))];
        }),
      );
      return found('keyword', where, k, (r) => {
        const words = wordsOf(r.text);
        return query.reduce((sum, q) => {
          const n = words.filter((w) => w === q).length;
          return sum + (rarity[q] * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * words.length) / average));
        }, 0);
      });
    },
    rows: () => [...rows.values()].map(clone),
  };
  function found(type, where, k, scoreOf) {
    const list = [...rows.values()]
      .filter((r) => matches(r, where))
      .map((r) => ({ row: r, score: scoreOf(r) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || (a.row.id < b.row.id ? -1 : 1))
      .slice(0, k)
      .map(({ row: { vector: _, ...row }, score }) => ({ ...clone(row), score: Math.round(score * 1e4) / 1e4 }));
    store.searches.push({ type, k, where: clone(where), returned: list.map((r) => r.id) });
    return list;
  }
  return store;
}

/** A table with a primary key, shared by all processes: `get`, `insert` (refuses a second row), `set`, `remove`, `take`. */
export function createTable() {
  const rows = new Map();
  return {
    async get(id) {
      return clone(rows.get(id));
    },
    async insert(id, row) {
      if (rows.has(id)) throw Object.assign(new Error(`There is already a row with the id ${id}.`), { code: 'DUPLICATE' });
      rows.set(id, clone(row));
    },
    async set(id, row) {
      rows.set(id, clone(row));
    },
    async remove(id) {
      rows.delete(id);
    },
    /** Removes a row and returns it, in one step (DELETE … RETURNING): of two callers, only one gets it. */
    async take(id) {
      const row = rows.get(id);
      rows.delete(id);
      return row;
    },
    rows: () => Object.fromEntries([...rows].map(([id, row]) => [id, clone(row)])),
  };
}
