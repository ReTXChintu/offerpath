// The MySQL plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// The learner writes SQL (or, in a few steps, an ES module that uses mysql2).
// Each run gets its own database on the shared server (services.mjs), with
// copies of the sample tables the step names, and drops it at the end.
//
// The step's checks.js is a real ES module run here, in Node:
//
//   export const tables = ['orders'];             // copies of shop.orders … (seed.mjs)
//   export const setup = `CREATE TABLE …; …`;     // optional SQL, or async (ctx) => {}, before the time limit
//   export default async function check(ctx, t) {
//     const run = await ctx.run();                // the learner's SQL; an error is one red line and ends the check
//     const plan = await ctx.explain(run.query);  // judge results and plans, not the text of the query
//     t.ok(plan.key('orders') !== null, 'An index is used', plan.line);
//   }
//
// t: ok, pass, fail, info, equal/eq, verdict, and rows(got, expected, label, { ordered }).
// ctx: code, step, database, uses(re), run(), q(sql, params) (as the harness, same database),
//   explain(sql), analyze(sql), rowsExamined(sql), indexes(table), columns(table),
//   session(name) (another connection as the learner: q, run, start, attempt), blocked(task),
//   race(scripts) (two transactions, statement by statement),
//   attempt(fn), and for JavaScript steps load(names), pool(options), call(label, fn), logs().
import { writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import mysql from 'mysql2/promise';

import { SAMPLE_TABLES } from './seed.mjs';
import { codeOnly, firstWord, short, splitSql } from './sql.mjs';

const CHECK_TIMEOUT_MS = 25_000;
const CALL_TIMEOUT_MS = 10_000;
const QUERY_TIMEOUT_MS = 10_000;
const MAX_ROWS = 50;

let server;
let database;
let admin;
let checks;
let ctx;
const logs = [];
const output = [];
const sessions = [];
const pools = [];
const secrets = [];

class Stop extends Error {}

/** How every connection reads values: dates and JSON as text, decimals as text, as the server sends them. */
const CONNECTION = {
  dateStrings: true,
  jsonStrings: true,
  supportBigNumbers: true,
  charset: 'utf8mb4',
  // Loopback only, with a password made at this start: there is no path to listen on.
  allowPublicKeyRetrieval: true,
};
const options = (who, extra = {}) => ({ host: server.host, port: server.port, ...server[who], ...CONNECTION, ...extra });

/** Makes this run's database and tables before the time limit starts. */
export async function prepare({ services, workDir, step, code }) {
  server = services;
  if (!server?.port) throw new Error('The MySQL server did not start.');
  database = `learn_${process.pid}_${basename(workDir).replace(/[^a-z0-9]/gi, '').toLowerCase()}`.slice(0, 60);
  secrets.push(workDir, process.env.OFFERPATH_PLUGIN_ROOT ?? '', server.learner.password, server.harness.password);
  const checksFile = join(workDir, 'checks.mjs');
  writeFileSync(checksFile, step.checks ?? 'export default async () => {};');
  checks = await import(pathToFileURL(checksFile).href);
  admin = await mysql.createConnection(options('harness'));
  await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci', [database]);
  await admin.query('USE ??', [database]);
  for (const table of checks.tables ?? []) {
    if (!SAMPLE_TABLES.includes(table)) throw new Error(`There is no sample table "${table}".`);
    await admin.query('CREATE TABLE ?? LIKE shop.??', [table, table]);
    await admin.query('INSERT INTO ?? SELECT * FROM shop.??', [table, table]);
  }
  ctx = makeContext({ step, code, workDir });
  if (typeof checks.setup === 'function') await checks.setup(ctx);
  else if (checks.setup) for (const s of splitSql(checks.setup)) await admin.query(s.sql);
  await ctx.refreshStats();
}

/** Removes paths, passwords and this run's database name from text we show. */
function hide(text) {
  let s = String(text ?? '');
  for (const secret of secrets.filter(Boolean).sort((a, b) => b.length - a.length))
    for (const form of new Set([secret, secret.split('\\').join('/')])) s = s.split(form).join('…');
  return database ? s.split(`\`${database}\`.`).join('').split(`${database}.`).join('').split(database).join('your database') : s;
}

const LEARNER = /learner-code\.mjs(?:\?v=\d+)?:(\d+)/;

/** MySQL's own error line ("ERROR 1062 (23000): …"), or a readable line for any other error. */
function describe(err) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const line = LEARNER.exec(err.stack ?? '')?.[1];
  const where = line ? ` (your code, line ${line})` : '';
  if (err.code === 'PROTOCOL_SEQUENCE_TIMEOUT')
    return `it did not finish in ${QUERY_TIMEOUT_MS / 1000} seconds${where}`;
  if (err.sqlMessage) return hide(`ERROR ${err.errno} (${err.sqlState ?? 'HY000'}): ${err.sqlMessage}${where}`);
  const msg = err.name && err.name !== 'Error' && !err.message.startsWith(err.name) ? `${err.name}: ${err.message}` : err.message;
  return hide(msg + where);
}

function show(v) {
  const s = inspect(v, { depth: 5, breakLength: Infinity, maxArrayLength: 12 });
  return hide(s.length > 400 ? `${s.slice(0, 397)}...` : s);
}

/** One value as the output table shows it. */
function cell(v) {
  if (v === null || v === undefined) return null;
  if (Buffer.isBuffer(v)) return `0x${v.toString('hex').toUpperCase()}`;
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return hide(s.length > 300 ? `${s.slice(0, 299)}…` : s);
}

/** Two values are the same when they print the same; numbers compare as numbers (10.50 and 10.5). */
function same(a, b) {
  const x = cell(a);
  const y = cell(b);
  if (x === y) return true;
  const num = /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i;
  return x !== null && y !== null && num.test(x) && num.test(y) && Math.abs(Number(x) - Number(y)) < 1e-6;
}
const rowText = (r) => `(${Object.values(r).map((v) => cell(v) ?? 'NULL').join(', ')})`;

function makeTester() {
  const results = [];
  const add = (r) => {
    results.push({ id: `check-${results.length + 1}`, ...r });
    return r.ok;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(actual, expected) || (typeof expected !== 'object' && same(actual, expected))
      ? add({ label, ok: true })
      : add({ label, ok: false, expected: show(expected), got: show(actual), message: hide(failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.`) });
  const fail = (label, message) => add({ label, ok: false, message: hide(message ?? label) });
  return {
    results,
    ok: (cond, label, failMessage) => (cond ? add({ label, ok: true }) : fail(label, failMessage)),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail,
    info: (label, info) => add({ label, ok: true, info: hide(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') => (v?.ok ? add({ label, ok: true, ...(v.message ? { message: v.message } : {}) }) : fail(label, v?.message ?? 'The check failed.')),
    /** Compares two lists of rows: the column names, the number of rows, then each row (in any order unless `ordered`). */
    rows(got, expected, label, { ordered = false, names = true } = {}) {
      if (!Array.isArray(got)) return fail(label, 'There is no result to compare: end with a SELECT.');
      if (names && got.length && expected.length) {
        const g = Object.keys(got[0]).join(', ');
        const e = Object.keys(expected[0]).join(', ');
        if (g.toLowerCase() !== e.toLowerCase())
          return add({ label, ok: false, expected: e, got: g, message: `The columns should be ${e}, but they are ${g}.` });
      }
      if (got.length !== expected.length)
        return add({ label, ok: false, expected: `${expected.length} rows`, got: `${got.length} rows`, message: `Expected ${expected.length} rows, got ${got.length}.` });
      const key = (r) => Object.values(r).map((v) => (/^-?\d+(\.\d+)?$/.test(cell(v) ?? '') ? String(Number(cell(v))) : (cell(v) ?? '∅'))).join('\u0001');
      const order = (list) => (ordered ? list : [...list].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)));
      const g = order(got);
      const e = order(expected);
      const at = e.findIndex((r, i) => {
        const x = Object.values(r);
        const y = Object.values(g[i]);
        return x.length !== y.length || x.some((v, k) => !same(v, y[k]));
      });
      if (at < 0) return add({ label, ok: true });
      return add({
        label,
        ok: false,
        expected: rowText(e[at]),
        got: rowText(g[at]),
        message: `${ordered ? `Row ${at + 1}` : 'A row'} should be ${rowText(e[at])}, but it is ${rowText(g[at])}.`,
      });
    },
  };
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Stop(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** Puts one statement's result into the output panel. */
function report(label, r) {
  if (output.length > 60) return;
  const text = (tone, s) => output.push({ type: 'text', tone, text: hide(s) });
  const name = `${label}${short(r.sql)}`;
  if (r.error) text('info', `${name}\n→ ${describe(r.error)}`);
  else if (!r.fields) {
    const id = r.insertId ? `, insert id ${r.insertId}` : '';
    text('info', `${name}\n→ OK, ${r.affectedRows} row${r.affectedRows === 1 ? '' : 's'} affected${id}`);
  } else if (r.rows.length === 1 && Object.values(r.rows[0]).some((v) => String(v).includes('\n'))) {
    // SHOW CREATE TABLE, EXPLAIN ANALYZE, SHOW ENGINE INNODB STATUS: text, not a table.
    text('info', `${name}\n${Object.values(r.rows[0]).map(String).find((v) => v.includes('\n'))}`);
  } else {
    text('info', `${name}\n→ ${r.rows.length} row${r.rows.length === 1 ? '' : 's'}`);
    output.push({
      type: 'table',
      title: name,
      fields: r.fields.map(hide),
      rows: r.rows.slice(0, MAX_ROWS).map((row) => Object.values(row).map(cell)),
      total: r.rows.length,
    });
  }
  for (const w of r.warnings) text('info', `${w.Level} ${w.Code}: ${w.Message}`);
}

/** Runs one statement and returns { sql, line, fields?, rows?, affectedRows, insertId, warnings, error? }. */
async function runStatement(conn, { sql, line }) {
  const out = { sql, line, fields: null, rows: null, affectedRows: 0, insertId: 0, warnings: [], error: null };
  let warnings = 0;
  try {
    const [result, fields] = await conn.query({ sql, timeout: QUERY_TIMEOUT_MS, rowsAsArray: true });
    if (Array.isArray(result)) {
      out.fields = fields.map((f) => f.name);
      // Two columns with one name would share a key: the second gets a number.
      const keys = out.fields.map((f, i) => (out.fields.indexOf(f) === i ? f : `${f} (${i + 1})`));
      out.rows = result.map((r) => Object.fromEntries(r.map((v, i) => [keys[i], v])));
    } else {
      out.affectedRows = result.affectedRows;
      out.insertId = result.insertId;
      out.changedRows = result.changedRows;
      warnings = result.warningStatus;
    }
    if (warnings && firstWord(sql) !== 'show') out.warnings = (await conn.query('SHOW WARNINGS'))[0];
  } catch (error) {
    out.error = error;
  }
  return out;
}

/** Runs a script statement by statement; stops at the first error. */
async function runScript(conn, text, label = '', after = null) {
  const results = [];
  for (const statement of splitSql(text)) {
    const r = await runStatement(conn, statement);
    results.push(r);
    report(label, r);
    if (r.error) break;
    await after?.(r, results);
  }
  return results;
}

function makeContext({ step, code, workDir }) {
  const one = async (sql, params) => (await admin.query({ sql, timeout: QUERY_TIMEOUT_MS }, params))[0];
  let learner = null;
  let t = null;
  let version = 0;

  async function open(name) {
    const conn = await mysql.createConnection(options('learner', { database }));
    conn.on('error', () => undefined);
    await conn.query('SET SESSION max_execution_time = 8000, innodb_lock_wait_timeout = 5, lock_wait_timeout = 5');
    const s = {
      name,
      id: conn.threadId,
      conn,
      /** The rows (or the OK result) of one statement; an error is thrown. */
      q: async (sql, params) => (await conn.query({ sql, timeout: QUERY_TIMEOUT_MS }, params))[0],
      /** Runs a script and shows it in the output, each line after this session's name. */
      run: (text, after) => runScript(conn, text, name ? `[${name}] ` : '', after),
      /** Starts a statement without waiting for it: a task with state 'running', 'done' or 'error'. */
      start(sql) {
        const task = { session: s, sql, state: 'running', result: null, error: null };
        task.promise = runStatement(conn, { sql, line: 1 }).then((r) => {
          task.result = r;
          task.error = r.error;
          task.state = r.error ? 'error' : 'done';
          return r;
        });
        return task;
      },
      /** One statement whose error is an answer: { rows, error, code, message }. */
      async attempt(sql) {
        const r = await runStatement(conn, { sql, line: 1 });
        return { ...r, code: r.error?.errno ?? null, message: r.error ? describe(r.error) : '' };
      },
    };
    sessions.push(s);
    return s;
  }

  const planOf = (rows) => {
    const at = (table) => rows.find((r) => r.table === table);
    const extra = (table) => (table ? (at(table)?.Extra ?? '') : rows.map((r) => r.Extra ?? '').join('; '));
    return {
      rows,
      row: at,
      type: (table) => at(table)?.type ?? null,
      key: (table) => at(table)?.key ?? null,
      extra,
      filesort: rows.some((r) => /Using filesort/.test(r.Extra ?? '')),
      temporary: rows.some((r) => /Using temporary/.test(r.Extra ?? '')),
      covering: (table) => /Using index(?! condition| for)/.test(extra(table)),
      /** One line for a message: "orders: ref on idx_status, about 120 rows, Using index". */
      line: hide(
        rows
          .map((r) => `${r.table ?? r.select_type}: ${r.type ?? '-'}${r.key ? ` on ${r.key}` : ', no index'}${(r.rows ?? null) !== null ? `, about ${r.rows} rows` : ''}${r.Extra ? `, ${r.Extra}` : ''}`)
          .join(' | '),
      ),
    };
  };

  return {
    code,
    step,
    database,
    workDir,
    show,
    describe,
    splitSql,
    codeOnly: codeOnly(code),
    uses: (re) => re.test(codeOnly(code)),
    logs: () => [...logs],
    set tester(v) {
      t = v;
    },

    /** Statistics as they are now, so the optimizer's choice does not depend on when a background job ran. */
    async refreshStats() {
      const list = await one("SELECT TABLE_NAME AS name FROM information_schema.tables WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'", [database]);
      if (list.length) await admin.query('ANALYZE NO_WRITE_TO_BINLOG TABLE ??', [list.map((r) => r.name)]);
    },

    /**
     * Runs the learner's SQL in their session. Returns { results, rows, query, session }:
     * every statement's result, the last result set's rows and the last SELECT's text.
     * An error is a red "Your SQL runs" line and ends the check, unless it is in `allow` (error numbers).
     * `after(result)` runs after each statement (another session doing something in between).
     */
    async run({ sql = code, allow = [], label = 'Your SQL runs', after = null } = {}) {
      learner ??= await open('');
      if (!splitSql(sql).length) {
        t.fail(label, 'There is no statement yet: write your SQL in the editor.');
        throw new Stop();
      }
      const results = await learner.run(sql, after);
      const failed = results.find((r) => r.error && !allow.includes(r.error.errno));
      if (failed) {
        t.fail(label, `Line ${failed.line}, ${short(failed.sql, 60)}: ${describe(failed.error)}`);
        throw new Stop();
      }
      const reads = results.filter((r) => ['select', 'with', 'table', 'values'].includes(firstWord(r.sql)) && r.rows);
      return {
        results,
        reads,
        rows: reads.at(-1)?.rows ?? null,
        query: reads.at(-1)?.sql ?? null,
        session: learner,
      };
    },
    /** The last SELECT of a run, or a red line that asks for one. */
    needQuery(run) {
      if (run.query) return run.query;
      t.fail('There is a query', 'End with the SELECT the task asks for.');
      throw new Stop();
    },

    q: one,
    /** EXPLAIN's rows, with helpers: type(table), key(table), extra(table), filesort, temporary, covering(table), line. */
    async explain(sql, on = admin) {
      return planOf((await on.query({ sql: `EXPLAIN FORMAT=TRADITIONAL ${sql}`, timeout: QUERY_TIMEOUT_MS }))[0]);
    },
    /** EXPLAIN ANALYZE's text (it runs the query). */
    analyze: async (sql) => Object.values((await one(`EXPLAIN ANALYZE ${sql}`))[0])[0],
    /** How many rows the server read to answer a statement: Rows_examined, as in the slow query log (0 for a bare COUNT(*) of a whole table). */
    async rowsExamined(sql) {
      const s = await open('count');
      await s.conn.query({ sql, timeout: QUERY_TIMEOUT_MS });
      const [r] = await one(
        `SELECT h.ROWS_EXAMINED AS n FROM performance_schema.events_statements_history h
         JOIN performance_schema.threads th USING (THREAD_ID)
         WHERE th.PROCESSLIST_ID = ? ORDER BY h.EVENT_ID DESC LIMIT 1`,
        [s.id],
      );
      return Number(r.n);
    },
    /** A table's indexes: [{ name, columns, unique, visible, descending, prefix, expressions, type }], PRIMARY first. */
    async indexes(table) {
      const rows = await one(
        `SELECT INDEX_NAME AS name, COLUMN_NAME AS col, EXPRESSION AS expr, NON_UNIQUE AS nonUnique, IS_VISIBLE AS visible,
                COLLATION AS dir, SUB_PART AS part, INDEX_TYPE AS type
         FROM information_schema.statistics WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY INDEX_NAME = 'PRIMARY' DESC, INDEX_NAME, SEQ_IN_INDEX`,
        [database, table],
      );
      const byName = new Map();
      for (const r of rows) {
        const i = byName.get(r.name) ?? { name: r.name, columns: [], unique: !Number(r.nonUnique), visible: r.visible === 'YES', descending: [], prefix: [], expressions: [], type: r.type };
        i.columns.push(r.col);
        i.descending.push(r.dir === 'D');
        i.prefix.push(r.part === null ? null : Number(r.part));
        i.expressions.push(r.expr);
        byName.set(r.name, i);
      }
      return [...byName.values()];
    },
    /** A table's columns by name: { type, nullable, key, extra, default, collation, generated }. */
    async columns(table) {
      const rows = await one(
        `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE = 'YES' AS nullable, COLUMN_KEY AS k, EXTRA AS extra,
                COLUMN_DEFAULT AS def, COLLATION_NAME AS collation, GENERATION_EXPRESSION AS gen
         FROM information_schema.columns WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
        [database, table],
      );
      return Object.fromEntries(
        rows.map((r) => [r.name, { type: r.type, nullable: !!r.nullable, key: r.k, extra: r.extra, default: r.def, collation: r.collation, generated: r.gen }]),
      );
    },
    async hasTable(table) {
      return (await one('SELECT 1 FROM information_schema.tables WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [database, table])).length > 0;
    },

    session: open,
    /**
     * Whether a started statement (session.start) is waiting for a lock. It asks the server's own
     * lock views until the statement waits, ends or `ms` passed, so the answer does not depend on timing.
     */
    async blocked(task, ms = 4000) {
      const until = Date.now() + ms;
      while (task.state === 'running' && Date.now() < until) {
        const [r] = await one(
          `SELECT (SELECT COUNT(*) FROM performance_schema.data_lock_waits w WHERE w.REQUESTING_THREAD_ID = th.THREAD_ID) AS row_waits,
                  th.PROCESSLIST_STATE LIKE 'Waiting for%lock' AS metadata_wait
           FROM performance_schema.threads th WHERE th.PROCESSLIST_ID = ?`,
          [task.session.id],
        );
        if (r && (Number(r.row_waits) > 0 || Number(r.metadata_wait) === 1)) return true;
        await new Promise((done) => setTimeout(done, 20));
      }
      return false;
    },

    /**
     * Runs scripts in sessions of their own, one statement each in turn: { name, sql, before? }.
     * A statement that waits for a lock is left waiting while the others go on, so two transactions
     * always meet in the same order. Returns, per script, { name, session, results, waited, error }.
     */
    async race(scripts) {
      const runs = [];
      for (const { name, sql, before } of scripts) {
        const session = await open(name);
        if (before) await session.q(before);
        runs.push({ name, session, todo: splitSql(sql), results: [], task: null, waited: false, error: null });
      }
      const busy = (r) => r.task || (r.todo.length && !r.error);
      const until = Date.now() + 15_000;
      while (runs.some(busy)) {
        if (Date.now() > until) throw new Stop('Two sessions waited for each other for 15 seconds.');
        for (const r of runs.filter(busy)) {
          r.task ??= r.session.start(r.todo[0].sql);
          if (r.task.state === 'running' && (await ctx.blocked(r.task))) {
            if (!r.task.reported) output.push({ type: 'text', tone: 'info', text: `[${r.name}] ${short(r.task.sql)}\n→ waits for a lock` });
            r.task.reported = true;
            r.waited = true;
            // Everybody waits: give the server's deadlock check or lock timeout a moment.
            if (runs.filter(busy).every((x) => x.task?.reported)) await new Promise((done) => setTimeout(done, 50));
            continue;
          }
          const result = await r.task.promise;
          r.task = null;
          r.todo.shift();
          r.results.push(result);
          report(`[${r.name}] `, result);
          if (result.error) {
            r.error = result.error;
            await r.session.q('ROLLBACK');
          }
        }
      }
      return runs;
    },

    /** Imports the learner's module fresh (JavaScript steps); a load error or a missing export ends the check. */
    async load(names = []) {
      const file = join(workDir, 'learner-code.mjs');
      writeFileSync(file, code);
      version += 1;
      let mod;
      try {
        mod = await import(`${pathToFileURL(file).href}?v=${version}`);
      } catch (err) {
        t.fail('Your code loads', describe(err));
        throw new Stop();
      }
      for (const n of names) {
        if (typeof mod[n] === 'function') continue;
        t.fail(`\`${n}\` is exported`, mod[n] === undefined ? `Keep \`export\` and the name \`${n}\`: the checks call it. Did you rename or delete it?` : `\`${n}\` should be a function, but it is ${show(mod[n])}.`);
        throw new Stop();
      }
      return mod;
    },
    /** A mysql2 pool on this run's database, as the learner. */
    async pool(extra = {}) {
      const p = mysql.createPool(options('learner', { database, connectionLimit: 5, ...extra }));
      pools.push(p);
      return p;
    },
    /** Awaits fn(); on a throw or a hang, one red line with `label`, and the check ends. */
    async call(label, fn, ms = CALL_TIMEOUT_MS) {
      try {
        return await withTimeout(Promise.resolve().then(fn), ms, `It did not finish in ${ms / 1000} seconds. Is an await missing, or a connection never released?`);
      } catch (err) {
        t.fail(label, err instanceof Stop ? err.message : `It threw: ${describe(err)}`);
        throw new Stop();
      }
    },
    /** Like call(), but returns { value, error, message } instead of ending the check. */
    async attempt(fn, ms = CALL_TIMEOUT_MS) {
      try {
        return { value: await withTimeout(Promise.resolve().then(fn), ms, 'It did not finish in time.'), error: null, message: '' };
      } catch (error) {
        return { value: undefined, error, message: error instanceof Stop ? error.message : describe(error) };
      }
    },
    /** Ends the check here (after a red line that makes the rest pointless). */
    stop() {
      throw new Stop();
    },
    output(title, value) {
      output.push({ type: 'json', title, value });
    },
  };
}

/** Runs the step's checks, then drops this run's database. */
export async function check() {
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) => {
      const line = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? describe(a) : show(a))).join(' ');
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + hide(line));
      if (logs.length > 300) logs.shift();
    };
  }
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describe(err)}. Is an await missing?`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed: ${describe(err)}`;
  });

  const t = makeTester();
  ctx.tester = t;
  try {
    await withTimeout(
      Promise.resolve().then(() => checks.default(ctx, t)),
      CHECK_TIMEOUT_MS,
      `The checks did not finish in ${CHECK_TIMEOUT_MS / 1000} seconds. Is a statement waiting for a lock, or an await missing?`,
    );
  } catch (err) {
    if (err instanceof Stop) {
      if (err.message) t.fail('Your code finishes in time', err.message);
    } else t.fail('The checks ran', `Something went wrong while checking: ${describe(err)}`);
  }
  if (crashed) t.fail('Nothing crashed in the background', crashed);
  if (!t.results.length) t.fail('Checks ran', 'No check ran.');

  await cleanUp();
  if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
  return { checks: t.results, output };
}

/** Ends this run's connections on the server (they may hold locks), then drops its database. */
async function cleanUp() {
  try {
    const [mine] = await admin.query("SELECT ID AS id FROM information_schema.processlist WHERE DB = ? AND USER = 'learner'", [database]);
    for (const { id } of mine) await admin.query('KILL ?', [id]).catch(() => undefined);
    for (const s of sessions) s.conn.destroy();
    for (const p of pools) await withTimeout(p.end(), 500, '').catch(() => undefined);
    await admin.query('SET SESSION lock_wait_timeout = 5');
    await admin.query('DROP DATABASE IF EXISTS ??', [database]);
    admin.destroy();
  } catch {
    /* the server is thrown away with the helper */
  }
}
