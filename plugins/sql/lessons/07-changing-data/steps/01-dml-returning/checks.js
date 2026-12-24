// State check for "INSERT, UPDATE, DELETE with RETURNING", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export async function before(ctx) {
  return (async ({ q }) => {
      const r = await q(`SELECT id FROM orders WHERE status = 'pending' AND created_at < '2025-03-01' ORDER BY id`);
      const total = await q(`SELECT COUNT(*) AS n FROM orders WHERE status = 'pending'`);
      return { ids: r.map((x) => x.id), pendingTotal: Number(total[0].n) };
    })(ctx);
}

export default async function check(ctx, t) {
  const verdict = await (async function ({ q, before, results }) {
      const left = await q(`SELECT COUNT(*) AS n FROM orders WHERE status = 'pending' AND created_at < '2025-03-01'`);
      if (Number(left[0].n) > 0) return fail(`There are still ${left[0].n} pending orders before 2025-03-01. Did you run an UPDATE?`);
      const total = await q(`SELECT COUNT(*) AS n FROM orders WHERE status = 'pending'`);
      if (Number(total[0].n) !== before.pendingTotal - before.ids.length) {
        return fail('Too many orders changed: newer pending orders must stay pending. Check your WHERE.');
      }
      const cancelled = await q(`SELECT COUNT(*) AS n FROM orders WHERE id = ANY($1::int[]) AND status = 'cancelled'`, [`{${before.ids.join(',')}}`]);
      if (Number(cancelled[0].n) !== before.ids.length) return fail("The old pending orders should now have status 'cancelled'.");
      const last = [...results].reverse().find((r) => r.fields.length);
      if (!last || firstWord(last.sql) !== 'update') return fail('The data is right, but add RETURNING id to the UPDATE so it returns the changed ids.');
      if (last.rows.length !== before.ids.length || last.fields[0] !== 'id') {
        return fail(`RETURNING should give the ${before.ids.length} changed ids (column "id").`);
      }
      return pass(`Correct! ${before.ids.length} orders cancelled, and RETURNING gave their ids in the same statement.`);
    })(ctx);
  t.verdict(verdict, "INSERT, UPDATE, DELETE with RETURNING");
}
