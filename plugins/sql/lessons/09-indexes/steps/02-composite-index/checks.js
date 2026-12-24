// State check for "Composite indexes: column order matters", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q, explain }) {
      const idx = await indexes(q, 'orders');
      const good = idx.find((i) => (i.keys ?? '').startsWith('status,created_at'));
      if (!good) {
        const wrong = idx.find((i) => (i.keys ?? '').startsWith('created_at'));
        return fail(wrong
          ? 'Your index starts with created_at (a range column). Put the equality column first: (status, created_at).'
          : 'No index on orders (status, created_at) yet.');
      }
      const plan = await explain(`SELECT id, created_at FROM orders WHERE status = 'pending' AND created_at >= '2026-06-01' ORDER BY created_at LIMIT 20`);
      if (!plan.includes(good.name)) return fail('The index exists, but the plan does not use it:\n' + plan);
      return pass('Correct! The rows come out of the index already filtered and sorted (no Sort node):\n' + plan);
    })(ctx);
  t.verdict(verdict, "Composite indexes: column order matters");
}
