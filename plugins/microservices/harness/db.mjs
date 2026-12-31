// A small in-memory database for the Microservices plugin: tables of rows
// keyed by `id`, a unique constraint on that key, and all-or-nothing
// transactions. Enough to practise idempotency keys, the outbox and the inbox;
// it is not a SQL engine.
//
//   await db.insert('orders', { id: 'o1', status: 'new' });   // a second insert of o1 rejects, code 'DUPLICATE'
//   await db.transaction(async (tx) => {
//     await tx.insert('orders', order);
//     await tx.insert('outbox', event);                       // throws → neither row exists
//   });
//
// Every call is async and gives up its turn once, as a real driver does, so
// "read, then decide, then write" really can interleave with another request.
//
// Where it simplifies: transactions run one at a time (like SQLite), so there
// are no isolation levels, row locks or deadlocks to handle; statements outside
// a transaction don't wait for one. The only index is the primary key.
import { AsyncLocalStorage } from 'node:async_hooks';

import { clone, createHooks, never } from './shared.mjs';

export class DbError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'DbError';
    this.code = code;
  }
}

export function createDb() {
  const tables = new Map();
  const failures = [];
  const hooks = createHooks();
  const inTransaction = new AsyncLocalStorage();
  let lock = Promise.resolve();
  const base = (table) => {
    if (!tables.has(table)) tables.set(table, new Map());
    return tables.get(table);
  };
  const duplicate = (table, id) =>
    new DbError(`duplicate key value violates unique constraint "${table}_pkey" (id ${id})`, 'DUPLICATE');
  const idOf = (row) => {
    if (row === null || typeof row !== 'object' || row.id === undefined || row.id === null)
      throw new DbError('A row needs an `id` (the primary key).', 'NO_ID');
    return String(row.id);
  };
  function maybeFail(op, table) {
    const at = failures.findIndex((f) => f.op === op && (f.table === table || f.table === '*'));
    if (at < 0) return;
    const [f] = failures.splice(at, 1);
    throw f.error ?? new DbError(`The database is not reachable (${op}${table === '*' ? '' : ` on ${table}`}).`, 'DB_DOWN');
  }

  /** The statements over a view (the tables, or a transaction's changes over them), for one client. */
  function statements(view, client) {
    const statement =
      (op, run) =>
      async (table, ...args) => {
        await null;
        if (client.dead) return never();
        maybeFail(op, table);
        return clone(run(table, ...args));
      };
    return {
      insert: statement('insert', (table, row) => {
        const id = idOf(row);
        if (view.read(table, id) !== undefined) throw duplicate(table, id);
        view.write(table, id, clone(row), true);
        return row;
      }),
      get: statement('get', (table, id) => view.read(table, String(id))),
      update: statement('update', (table, id, patch) => {
        const current = view.read(table, String(id));
        if (current === undefined) throw new DbError(`No row ${id} in ${table}.`, 'NOT_FOUND');
        const change = typeof patch === 'function' ? patch(clone(current)) : patch;
        const row = { ...current, ...clone(change), id: current.id };
        view.write(table, String(id), row);
        return row;
      }),
      upsert: statement('upsert', (table, row) => {
        view.write(table, idOf(row), clone(row));
        return row;
      }),
      delete: statement('delete', (table, id) => {
        const had = view.read(table, String(id)) !== undefined;
        if (had) view.write(table, String(id), null);
        return had;
      }),
      find: statement('find', (table, predicate = () => true) =>
        view.ids(table).map((id) => view.read(table, id)).filter((row) => row !== undefined && predicate(clone(row))),
      ),
    };
  }

  const direct = {
    read: (table, id) => base(table).get(id),
    write: (table, id, row) => (row === null ? base(table).delete(id) : base(table).set(id, row)),
    ids: (table) => [...base(table).keys()],
  };

  /** One process's connection. After `kill()` nothing it awaits comes back and an open transaction is rolled back. */
  function connect() {
    const client = { dead: false };
    let died;
    const death = new Promise((resolve) => (died = resolve));
    return {
      ...statements(direct, client),
      /** Runs `fn(tx)`. What it wrote is saved only if it resolves; if it throws, nothing is saved. */
      async transaction(fn) {
        if (inTransaction.getStore())
          throw new DbError('A transaction is already open here: use its `tx` instead of starting another.', 'NESTED');
        const before = lock;
        let release;
        lock = new Promise((resolve) => (release = resolve));
        await before;
        const overlay = new Map();
        const inserted = [];
        const view = {
          read(table, id) {
            const mine = overlay.get(table);
            return mine?.has(id) ? (mine.get(id) ?? undefined) : base(table).get(id);
          },
          write(table, id, row, isInsert) {
            if (!overlay.has(table)) overlay.set(table, new Map());
            if (isInsert && !base(table).has(id)) inserted.push([table, id]);
            overlay.get(table).set(id, row);
          },
          ids: (table) => [...new Set([...base(table).keys(), ...(overlay.get(table)?.keys() ?? [])])],
        };
        try {
          if (client.dead) {
            release();
            return await never();
          }
          maybeFail('transaction', '*');
          const work = inTransaction.run(true, () => Promise.resolve(fn(statements(view, client))));
          work.catch(() => {});
          const result = await Promise.race([work, death]);
          if (client.dead) {
            release();
            return await never();
          }
          maybeFail('commit', '*');
          for (const [table, id] of inserted) if (overlay.get(table).get(id) && base(table).has(id)) throw duplicate(table, id);
          for (const [table, rows] of overlay) for (const [id, row] of rows) direct.write(table, id, row);
          release();
          hooks.fire('afterCommit');
          return client.dead ? await never() : result;
        } finally {
          release();
        }
      },
      kill() {
        client.dead = true;
        died();
      },
    };
  }

  return {
    ...connect(),
    connect,
    /** Check side: the next `n` calls of `op` on `table` reject ('*' is any table; `op` may be 'commit'). */
    failNext(op, table = '*', n = 1, error) {
      for (let i = 0; i < n; i++) failures.push({ op, table, error });
    },
    /** Check side: `once('afterCommit', fn)` runs right after a commit is saved, before its caller hears of it. */
    once: hooks.once,
    /** Check side: a table's saved rows, in insertion order (copies). */
    rows: (table) => [...base(table).values()].map(clone),
  };
}
