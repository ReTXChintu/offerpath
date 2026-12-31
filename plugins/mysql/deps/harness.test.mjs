// The MySQL plugin's harness and server, through the real Node helper and the
// installed pack (node scripts/playgrounds/build-packs.mjs mysql --install):
//   node --test plugins/mysql/deps/harness.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '../../../packages/playgrounds/node-helper/client.mjs';
import * as services from '../harness/services.mjs';
import { codeOnly, firstWord, short, splitSql } from '../harness/sql.mjs';
import { MYSQL_VERSION } from '../harness/version.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runs = path.join(root, 'runs');
const installed = existsSync(path.join(root, 'pack-data', 'mysql'));
const skip = installed ? false : 'the pack is not installed (build-packs.mjs mysql --install)';

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const gone = async (pid, ms = 5000) => {
  for (const until = Date.now() + ms; Date.now() < until; ) {
    if (!alive(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

test('splits a script the way the mysql client does', () => {
  const text = "-- a comment; with a semicolon\nSELECT 'a;b', \"c\\\";d\", `e;f`; # x;y\n/* z; */ SELECT 5--1;\n\n;SELECT /*+ MAX_EXECUTION_TIME(5) */ 1";
  const parts = splitSql(text);
  assert.deepEqual(parts.map((p) => p.line), [2, 3, 5]);
  assert.equal(parts[0].sql, "SELECT 'a;b', \"c\\\";d\", `e;f`");
  assert.equal(parts[1].sql, 'SELECT 5--1');
  assert.match(parts[2].sql, /MAX_EXECUTION_TIME/);
  assert.deepEqual(splitSql('-- nothing\n/* here */ ;'), []);
  assert.equal(firstWord('/* x */ (select 1)'), 'select');
  assert.equal(codeOnly("SELECT 'FOR UPDATE' -- SKIP\nFROM t").replace(/\s+/g, ' '), "SELECT '' FROM t");
  assert.equal(short('SELECT  1\n  FROM t', 10), 'SELECT 1 …');
});

let helper;
before(async () => {
  if (installed) helper = await startHelper({ roots: [root] });
});
after(async () => {
  await helper?.stop();
});

/** Runs a check script (its source) on the learner's code. */
const run = (checks, code = '') =>
  helper.run({
    root,
    content: root,
    harness: 'harness/index.mjs',
    services: 'harness/services.mjs',
    timeoutMs: 30_000,
    memoryMb: 384,
    setupTimeoutMs: 120_000,
    step: { id: 's', key: 'l/s', title: 't', check: { type: 'script' }, checks, extra: {} },
    code,
  });
const check = (body, head = '') => `${head}\nexport default async function check(ctx, t) {\n${body}\n}`;
const line = (r, label) => r.checks.find((c) => c.label === label);

test('a run: its own copy of the sample tables, results, plans and output', { skip }, async () => {
  const r = await run(
    check(
      `const run = await ctx.run();
       t.rows(run.rows, [{ id: 7 }], 'rows');
       t.equal((await ctx.q('SELECT COUNT(*) AS n FROM orders'))[0].n, 30000, 'orders');
       const plan = await ctx.explain('SELECT * FROM orders WHERE id = 7');
       t.ok(plan.type('orders') === 'const' && plan.key('orders') === 'PRIMARY', 'plan', plan.line);
       t.equal(await ctx.rowsExamined('SELECT SUM(total) FROM orders'), 30000, 'examined');
       t.equal((await ctx.q('SELECT VERSION() AS v'))[0].v, '${MYSQL_VERSION}', 'version');`,
      "export const tables = ['orders'];",
    ),
    'DELETE FROM orders WHERE id = 1;\nINSERT INTO orders (id, customer_id, status, created_at) VALUES (1, 1, \'paid\', NOW());\nSELECT id FROM orders WHERE id = 7;',
  );
  assert.equal(r.passed, true, JSON.stringify(r.checks));
  assert.ok(r.output.some((o) => o.type === 'table' && o.rows[0][0] === '7'));
  assert.ok(!JSON.stringify(r).includes('learn_'), 'the database name is hidden');
});

test('an SQL error is one red line with MySQL’s message and the learner’s line', { skip }, async () => {
  const r = await run(check("await ctx.run(); t.pass('never');", "export const tables = ['products'];"), '-- first\nSELECT 1;\n\nSELECT nam FROM products;');
  assert.equal(r.passed, false);
  assert.equal(r.checks.length, 1);
  assert.match(line(r, 'Your SQL runs').message, /^Line 4, SELECT nam FROM products: ERROR 1054 \(42S22\): Unknown column 'nam'/);
  const empty = await run(check('await ctx.run();'), '-- TODO');
  assert.match(line(empty, 'Your SQL runs').message, /no statement yet/);
});

test('rows: names, count, order and values are told apart', { skip }, async () => {
  const r = await run(
    check(`const a = [{ n: '1.50' }, { n: '2' }];
      t.rows(a, [{ n: 2 }, { n: 1.5 }], 'any order');
      t.rows(a, [{ n: 2 }, { n: 1.5 }], 'ordered', { ordered: true });
      t.rows(a, [{ m: 2 }, { m: 1.5 }], 'names');
      t.rows(a, [{ n: 2 }], 'count');
      t.rows([{ n: null }], [{ n: '' }], 'null');`),
  );
  assert.deepEqual(r.checks.map((c) => c.ok), [true, false, false, false, false]);
  assert.match(line(r, 'ordered').message, /Row 1 should be \(2\), but it is \(1\.50\)/);
});

test('two real sessions: a waiting statement, a deadlock, and nothing left behind', { skip }, async () => {
  const setup = "export const setup = 'CREATE TABLE a (id INT PRIMARY KEY, n INT); INSERT INTO a VALUES (1, 0), (2, 0)';";
  const move = (x, y) => `START TRANSACTION; UPDATE a SET n = n + 1 WHERE id = ${x}; UPDATE a SET n = n + 1 WHERE id = ${y}; COMMIT`;
  const r = await run(
    check(
      `const [a, b] = await ctx.race([{ name: 'A', sql: '${move(1, 2)}' }, { name: 'B', sql: '${move(2, 1)}' }]);
       const errors = [a, b].map((x) => x.error?.errno).filter(Boolean);
       t.equal(errors, [1213], 'one deadlock');
       const s = await ctx.session('left open');
       await s.q('START TRANSACTION');
       await s.q('UPDATE a SET n = 9 WHERE id = 1');
       const other = await ctx.session('waiting');
       t.ok(await ctx.blocked(other.start('UPDATE a SET n = 8 WHERE id = 1')), 'blocked');
       const free = other === s ? null : (await ctx.session('free')).start('UPDATE a SET n = 8 WHERE id = 2');
       t.ok(!(await ctx.blocked(free)), 'not blocked');`,
      setup,
    ),
  );
  assert.equal(r.passed, true, JSON.stringify(r.checks));
  // The next run sees a server with no database and no session of the last one.
  const next = await run(
    check(`const [d] = await ctx.q("SELECT COUNT(*) AS n FROM information_schema.schemata WHERE SCHEMA_NAME LIKE 'learn%'");
      const [p] = await ctx.q("SELECT COUNT(*) AS n FROM information_schema.processlist WHERE USER = 'learner'");
      t.equal([Number(d.n), Number(p.n)], [1, 0], 'clean');`),
  );
  assert.equal(next.passed, true, JSON.stringify(next.checks));
});

test('the learner’s account can’t change the server or the sample data, or read files', { skip }, async () => {
  const r = await run(
    check(`const s = await ctx.session('x');
      const codes = [];
      for (const sql of ['DROP DATABASE shop', 'SELECT * FROM shop.orders LIMIT 1', 'SET GLOBAL max_connections = 5', 'SHUTDOWN', "SELECT 1 INTO OUTFILE 'x.txt'", "CREATE USER 'u'"])
        codes.push(!!(await s.attempt(sql)).error);
      t.equal(codes, [true, true, true, true, true, true], 'refused');
      t.equal((await s.attempt('SELECT * FROM sys.innodb_lock_waits')).error, null, 'the lock views work');
      t.equal((await s.attempt('SHOW ENGINE INNODB STATUS')).error, null, 'the InnoDB report works');`),
  );
  assert.equal(r.passed, true, JSON.stringify(r.checks));
});

test('a statement that never ends is stopped, and the next run works', { skip }, async () => {
  const started = Date.now();
  const r = await run(check("await ctx.run(); t.fail('never');"), 'DO SLEEP(60);');
  assert.ok(Date.now() - started < 15_000);
  assert.match(line(r, 'Your SQL runs').message, /did not finish in 10 seconds/);
  assert.equal((await run(check("t.pass('ok');"))).passed, true);
});

test('what the lessons say is what the server does', { skip }, async () => {
  const r = await run(
    check(
      `const s = await ctx.session('s');
       const q = (sql) => s.q(sql);
       t.equal((await q('SELECT "city" FROM customers ORDER BY id LIMIT 2')).map((x) => x.city), ['city', 'city'], 'from-postgres/quoting');
       t.equal((await q('SELECT city FROM customers ORDER BY id LIMIT 2')).map((x) => x.city), ['Berlin', 'London'], 'from-postgres/quoting: the first two cities');

       await q("SET SESSION sql_mode = ''");
       await q('CREATE TABLE stock (name VARCHAR(5), qty TINYINT UNSIGNED)');
       const put = await s.attempt("INSERT INTO stock VALUES ('Keyboard', 300)");
       t.equal(await q('SELECT * FROM stock'), [{ name: 'Keybo', qty: 255 }], 'types-and-text/strict-mode');
       t.equal(put.warnings.length, 2, 'types-and-text/strict-mode: two warnings');
       await q('SET SESSION sql_mode = DEFAULT');
       t.equal((await s.attempt("INSERT INTO stock VALUES ('Keyboard', 300)")).code, 1406, 'types-and-text/strict-mode: the default refuses');

       await q('CREATE INDEX idx_customer ON orders (customer_id)');
       const cover = [];
       for (const sql of ['SELECT id FROM orders WHERE customer_id = 42', 'SELECT status FROM orders WHERE customer_id = 42', "SELECT id FROM orders WHERE customer_id = 42 AND status = 'paid'", 'SELECT * FROM orders WHERE customer_id = 42 LIMIT 1'])
         cover.push((await ctx.explain(sql)).covering('orders'));
       t.equal(cover, [true, false, false, false], 'innodb/secondary-index');

       const plan = await ctx.explain("SELECT id, total FROM orders WHERE status = 'pending' ORDER BY created_at DESC LIMIT 20");
       t.ok(plan.type('orders') === 'ALL' && plan.filesort && plan.key('orders') === null, 'explain/read-extra', plan.line);

       await ctx.q('UPDATE products SET stock = 10 WHERE id = 7');
       const [a] = await ctx.race([
         { name: 'A', sql: 'START TRANSACTION; SELECT stock FROM products WHERE id = 7; DO 1; SELECT stock FROM products WHERE id = 7; UPDATE products SET stock = stock - 1 WHERE id = 7; SELECT stock FROM products WHERE id = 7; COMMIT' },
         { name: 'B', sql: 'DO 1; UPDATE products SET stock = 5 WHERE id = 7' },
       ]);
       t.equal(a.results.filter((x) => x.rows).map((x) => x.rows[0].stock), [10, 10, 4], 'isolation/snapshot');

       await q('CREATE TABLE bookings (id INT AUTO_INCREMENT PRIMARY KEY, room INT NOT NULL, KEY (room))');
       await q('INSERT INTO bookings (room) VALUES (10), (20)');
       for (const [level, room, waits] of [['REPEATABLE READ', 12, true], ['REPEATABLE READ', 25, false], ['READ COMMITTED', 13, false]]) {
         const [, b] = await ctx.race([
           { name: 'A', before: 'SET SESSION TRANSACTION ISOLATION LEVEL ' + level, sql: 'START TRANSACTION; SELECT * FROM bookings WHERE room = 15 FOR UPDATE; DO 1; ROLLBACK' },
           { name: 'B', sql: 'DO 1; INSERT INTO bookings (room) VALUES (' + room + ')' },
         ]);
         t.equal(b.waited, waits, 'locks/gap-lock: room ' + room + ' at ' + level);
         await ctx.q('DELETE FROM bookings WHERE room NOT IN (10, 20)');
       }

       await q("CREATE TABLE articles (id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(80), FULLTEXT (title))");
       await q("INSERT INTO articles (title) VALUES ('Go for Node developers')");
       t.equal((await q("SELECT id FROM articles WHERE MATCH (title) AGAINST ('go')")).length, 0, 'json-and-search/short-words');
       t.equal((await q("SELECT id FROM articles WHERE MATCH (title) AGAINST ('node')")).length, 1, 'json-and-search/short-words: node is found');

       const alter = (n) => s.attempt('ALTER TABLE orders MODIFY status VARCHAR(' + n + ') NOT NULL, ALGORITHM = INPLACE, LOCK = NONE');
       t.equal([(await alter(60)).code, (await alter(80)).code], [null, 1846], 'operations/online-ddl: 60 characters in place, 80 not');
       t.equal((await s.attempt('ALTER TABLE orders MODIFY total INT NOT NULL, ALGORITHM = INPLACE')).code, 1846, 'operations/online-ddl: a type change copies');

       const tuple = "SELECT id FROM orders WHERE (created_at, id) < ('2026-03-15 11:20:00', 18943) ORDER BY created_at DESC, id DESC LIMIT 20";
       await q('CREATE INDEX idx_created ON orders (created_at, id)');
       t.ok((await ctx.rowsExamined(tuple)) > 10000, 'slow-queries/keyset: a row comparison does not seek');
       const full = await s.attempt('SELECT * FROM products FULL JOIN stock ON stock.qty = products.id');
       t.ok(full.code !== 1064, 'modern-sql/full-join: FULL is read as an alias', full.message);`,
      "export const tables = ['customers', 'orders', 'products'];",
    ),
  );
  assert.deepEqual(r.checks.filter((c) => !c.ok), []);
  assert.equal(r.checks.length, 17);
});

test('the server: this computer only, a free port, a password, and gone after stop', { skip }, async () => {
  // Its own folder, so it doesn't touch the helper's server above.
  const value = await services.start({ root });
  try {
    assert.notEqual(value.port, 3306);
    const mysql = createRequire(path.join(root, 'x.js'))('mysql2/promise');
    const connect = (user, password) => mysql.createConnection({ host: value.host, port: value.port, user, password, allowPublicKeyRetrieval: true });
    for (const [user, password] of [['root', ''], ['learner', ''], ['harness', 'set-at-start'], ['harness', 'build-only']])
      await assert.rejects(connect(user, password), /Access denied|locked/);
    await (await connect('learner', value.learner.password)).end();
    const outside = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address;
    if (outside)
      await new Promise((resolve, reject) => {
        const s = net.connect({ port: value.port, host: outside, timeout: 1500 });
        s.once('connect', () => reject(new Error('MySQL answers on the network')));
        s.once('error', resolve);
        s.once('timeout', () => (s.destroy(), resolve()));
      });
  } finally {
    await services.stop();
  }
  assert.equal(await gone(value.pid), true);
  assert.equal(readdirSync(runs).some((n) => n.startsWith(`mysql-${process.pid}-`)), false);
});

test('a stopped helper leaves no server; a killed one’s server is ended at the next start', { skip }, async () => {
  const pidOf = "t.info('pid', (await ctx.q(\"SELECT @@pid_file AS f\"))[0].f);";
  const { readFileSync } = await import('node:fs');
  const serverPid = async () => {
    const r = await run(check(pidOf));
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    const dir = readdirSync(runs).filter((n) => n.startsWith(`mysql-${helper.child.pid}-`));
    assert.equal(dir.length, 1);
    return Number(readFileSync(path.join(runs, dir[0], 'server.pid'), 'utf8'));
  };
  const first = await serverPid();
  await helper.stop();
  assert.equal(await gone(first), true, 'after a clean stop');

  helper = await startHelper({ roots: [root] });
  const second = await serverPid();
  helper.child.kill('SIGKILL');
  await gone(helper.child.pid);
  helper = await startHelper({ roots: [root] });
  const third = await serverPid();
  assert.notEqual(third, second);
  assert.equal(await gone(second), true, 'the killed helper’s server');
  await helper.stop();
  assert.equal(await gone(third), true);
});
