// State check for "Covering indexes and Index Only Scan", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ explain }) {
      const plan = await explain('SELECT customer_id, total FROM orders WHERE customer_id = 42');
      if (!plan.includes('Index Only Scan')) return fail('Not an Index Only Scan yet:\n' + plan + '\nThe index must contain total too (INCLUDE).');
      return pass('Correct! The query is answered from the index alone:\n' + plan);
    })(ctx);
  t.verdict(verdict, "Covering indexes and Index Only Scan");
}
