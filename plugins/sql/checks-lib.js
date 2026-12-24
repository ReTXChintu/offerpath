// Helpers every SQL state check can use. Converted from the SQL playground:
// engine/compare.js, engine/sqlsplit.js and the top of lessons/checks.js.
// ctx.q(sql, params) → rows as objects (values as text), ctx.explain(query) → the plan,
// ctx.db.exec(sql) runs a statement. Return { ok, message } from a check, or use t.

// Compare the learner's result set with the solution's result set.
// Values arrive as text (exactly as PostgreSQL prints them). Numbers are compared as numbers,
// so 5 and 5.00 are equal; everything else is compared as text.

const NUM = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

function sameValue(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (NUM.test(a) && NUM.test(b)) {
    const x = Number(a);
    const y = Number(b);
    return Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(x), Math.abs(y));
  }
  return false;
}

function canon(v) {
  if (v === null) return '\u0000NULL';
  if (NUM.test(v)) return 'n:' + Number(v).toPrecision(12);
  return 's:' + v;
}

const show = (row) => '(' + row.map((v) => (v === null ? 'NULL' : v)).join(', ') + ')';

function compareResults(expected, actual, { ordered = false } = {}) {
  if (!actual) {
    return { ok: false, message: 'Your SQL did not return any rows. Write a SELECT (or add RETURNING).' };
  }
  const ef = expected.fields;
  const af = actual.fields;
  if (ef.length !== af.length) {
    return {
      ok: false,
      message: `Column count differs: expected ${ef.length} column(s) [${ef.join(', ')}], you returned ${af.length} [${af.join(', ')}].`,
    };
  }
  const lower = (a) => a.map((f) => f.toLowerCase());
  if (lower(ef).join('|') !== lower(af).join('|')) {
    const sameSet = [...lower(ef)].sort().join('|') === [...lower(af)].sort().join('|');
    return {
      ok: false,
      message: sameSet
        ? `Same columns but in a different order. Expected: ${ef.join(', ')}. Yours: ${af.join(', ')}.`
        : `Column names differ. Expected: ${ef.join(', ')}. Yours: ${af.join(', ')}. Use AS to rename a column.`,
    };
  }
  const er = expected.rows;
  const ar = actual.rows;
  if (er.length !== ar.length) {
    return {
      ok: false,
      message: `Row count differs: expected ${er.length} row(s), you returned ${ar.length}.`,
    };
  }
  let e = er;
  let a = ar;
  if (!ordered) {
    const key = (r) => r.map(canon).join('\u0001');
    e = [...er].sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
    a = [...ar].sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
  }
  for (let i = 0; i < e.length; i++) {
    for (let j = 0; j < e[i].length; j++) {
      if (!sameValue(e[i][j], a[i][j])) {
        return {
          ok: false,
          message: ordered
            ? `Row ${i + 1} differs (order matters here). Expected ${show(e[i])}, yours ${show(a[i])}. Column "${ef[j]}".`
            : `The rows differ. First difference (after sorting both): expected ${show(e[i])}, yours ${show(a[i])}. Column "${ef[j]}".`,
        };
      }
    }
  }
  return { ok: true, message: `Correct! ${er.length} row(s) match${ordered ? ', in the right order' : ''}.` };
}

// Split a SQL script into single statements.
// Knows about 'strings', "identifiers", $tag$ dollar quotes $tag$, -- comments and /* comments */.
// Returns statements without the trailing semicolon; comment-only parts are dropped.

function splitSql(text) {
  const out = [];
  let start = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '-' && next === '-') {
      const end = text.indexOf('\n', i);
      i = end === -1 ? n : end + 1;
    } else if (c === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (text[i] === '/' && text[i + 1] === '*') { depth++; i += 2; }
        else if (text[i] === '*' && text[i + 1] === '/') { depth--; i += 2; }
        else i++;
      }
    } else if (c === "'" || c === '"') {
      i++;
      while (i < n) {
        if (text[i] === c) {
          if (text[i + 1] === c) { i += 2; continue; } // '' or "" escape
          i++;
          break;
        }
        i++;
      }
    } else if (c === '$') {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(text.slice(i));
      if (m && !/[A-Za-z0-9_]/.test(text[i - 1] ?? '')) {
        const tag = m[0];
        const end = text.indexOf(tag, i + tag.length);
        i = end === -1 ? n : end + tag.length;
      } else i++;
    } else if (c === ';') {
      push(text.slice(start, i));
      i++;
      start = i;
    } else i++;
  }
  push(text.slice(start));
  return out;

  function push(part) {
    const trimmed = part.trim();
    if (trimmed && stripComments(trimmed).trim()) out.push(trimmed);
  }
}

// Remove comments (outside strings) so we can look at the first keyword.
function stripComments(sql) {
  return sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
}

function firstWord(stmt) {
  const m = /^[\s(]*([A-Za-z]+)/.exec(stripComments(stmt));
  return m ? m[1].toLowerCase() : '';
}

// Statements that are safe inside "BEGIN READ ONLY ... ROLLBACK":
// anything except transaction control and session-level commands.
const UNSAFE_IN_READONLY = new Set([
  'begin', 'start', 'commit', 'end', 'rollback', 'abort', 'savepoint', 'release',
  'prepare', 'set', 'reset', 'discard', 'vacuum', 'checkpoint', 'load', 'do', 'call',
]);

function isReadOnlyScript(statements) {
  return statements.every((s) => !UNSAFE_IN_READONLY.has(firstWord(s)));
}

// State checks: for lessons where the answer is a change in the database
// (a new index, a constraint, updated rows), not just a result table.
// Each check runs on a fresh copy of the sample database, after the learner's SQL.
//
// check({ q, db, before, sql, statements, results, explain, rolledBack }) => { ok, message }
//   q(sql, params)  -> rows as objects, every value as text ('t'/'f' for booleans)
//   explain(query)  -> the EXPLAIN plan as text

const pass = (message) => ({ ok: true, message });
const fail = (message) => ({ ok: false, message });

async function tableExists(q, name) {
  const r = await q(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${name}`]);
  return r[0].ok === 't';
}

// Run a statement that should fail; return the error (or null if it worked).
async function tryStmt(db, sql) {
  await db.exec('SAVEPOINT probe');
  try {
    await db.exec(sql);
    await db.exec('RELEASE SAVEPOINT probe');
    return null;
  } catch (e) {
    await db.exec('ROLLBACK TO SAVEPOINT probe');
    return e;
  }
}

// Index definitions on a table, with their key columns in order.
async function indexes(q, table) {
  return q(`
    SELECT i.relname AS name, pg_get_indexdef(ix.indexrelid) AS def,
           ix.indnkeyatts AS nkeys,
           (SELECT string_agg(COALESCE(a.attname, '(expr)'), ',' ORDER BY k.ord)
              FROM unnest(ix.indkey) WITH ORDINALITY k(attnum, ord)
              LEFT JOIN pg_attribute a ON a.attrelid = ix.indrelid AND a.attnum = k.attnum
             WHERE k.ord <= ix.indnkeyatts) AS keys
      FROM pg_index ix
      JOIN pg_class i ON i.oid = ix.indexrelid
      JOIN pg_class t ON t.oid = ix.indrelid
     WHERE t.relname = $1`, [table]);
}

const accountsAre = async (q, expected) => {
  const rows = await q('SELECT id, balance FROM accounts ORDER BY id');
  const got = Object.fromEntries(rows.map((r) => [r.id, Number(r.balance)]));
  const wrong = Object.entries(expected).filter(([id, b]) => got[id] !== b);
  if (!wrong.length) return null;
  return 'Balances are ' + rows.map((r) => `#${r.id}: ${Number(r.balance)}`).join(', ')
    + '. Expected ' + Object.entries(expected).map(([id, b]) => `#${id}: ${b}`).join(', ') + '.';
};

const usesIndex = (plan) => /Index (Only )?Scan|Bitmap Index Scan/.test(plan);

