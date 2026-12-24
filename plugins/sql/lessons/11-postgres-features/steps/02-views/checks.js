// State check for "Views and materialized views", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q }) {
      const mv = await q(`SELECT 1 FROM pg_matviews WHERE schemaname = 'public' AND matviewname = 'monthly_revenue'`);
      if (!mv.length) {
        const v = await q(`SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = 'monthly_revenue'`);
        return fail(v.length ? 'monthly_revenue is a normal view. Make it a MATERIALIZED view.' : 'No materialized view named monthly_revenue yet.');
      }
      const mine = await q('SELECT * FROM monthly_revenue');
      const fields = Object.keys(mine[0] ?? {});
      const ref = await q(`SELECT date_trunc('month', created_at)::date AS month, SUM(total) AS revenue FROM orders WHERE status IN ('paid','shipped') GROUP BY 1`);
      const cmp = compareResults(
        { fields: ['month', 'revenue'], rows: ref.map((r) => [r.month, r.revenue]) },
        { fields, rows: mine.map((r) => fields.map((f) => r[f])) },
      );
      if (!cmp.ok) return fail('The materialized view has the wrong data. ' + cmp.message);
      return pass('Correct! The result is stored; remember REFRESH MATERIALIZED VIEW when orders change.');
    })(ctx);
  t.verdict(verdict, "Views and materialized views");
}
