// State check for "Indexes and reading EXPLAIN", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q, explain }) {
      const idx = (await indexes(q, 'orders')).filter((i) => i.keys?.split(',')[0] === 'customer_id');
      if (!idx.length) return fail('No index on orders(customer_id) yet. Use CREATE INDEX.');
      const plan = await explain('SELECT * FROM orders WHERE customer_id = 42');
      if (!usesIndex(plan)) return fail('The index exists but the plan does not use it:\n' + plan);
      return pass('Correct! The plan now uses the index:\n' + plan);
    })(ctx);
  t.verdict(verdict, "Indexes and reading EXPLAIN");
}
