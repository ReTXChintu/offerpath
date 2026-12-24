// State check for "When indexes don't help (and what they cost)", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q, results, statements, explain }) {
      const idx = (await indexes(q, 'orders')).filter((i) => i.keys?.split(',')[0] === 'created_at');
      if (!idx.length) return fail('Keep the CREATE INDEX line: there is no index on orders(created_at).');
      const selects = statements.filter((s) => ['select', 'with'].includes(firstWord(s)));
      if (!selects.length) return fail('Write the SELECT query.');
      const last = [...results].reverse().find((r) => r.fields.length && ['select', 'with'].includes(firstWord(r.sql)));
      const ref = await q(`SELECT id, total FROM orders WHERE created_at >= '2026-03-15' AND created_at < '2026-03-16'`);
      const expected = { fields: ['id', 'total'], rows: ref.map((r) => [r.id, r.total]) };
      const cmp = compareResults(expected, last && { fields: last.fields, rows: last.rows });
      if (!cmp.ok) return fail('The rows are not the orders of 2026-03-15. ' + cmp.message);
      const plan = await explain(selects[selects.length - 1]);
      if (!usesIndex(plan)) return fail('Same rows, but the plan does not use the index:\n' + plan + '\nKeep created_at alone on one side: use a range.');
      return pass('Correct! Same rows, and now the index is used:\n' + plan);
    })(ctx);
  t.verdict(verdict, "When indexes don't help (and what they cost)");
}
