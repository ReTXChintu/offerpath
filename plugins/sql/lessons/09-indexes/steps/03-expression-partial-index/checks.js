// State check for "Expression and partial indexes", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ explain }) {
      const plan = await explain(`SELECT id FROM customers WHERE lower(email) = 'diya.sharma1@example.com'`);
      if (!usesIndex(plan)) return fail('The lookup still does not use an index:\n' + plan + '\nThe index must be on the expression lower(email).');
      return pass('Correct! The expression index is used:\n' + plan);
    })(ctx);
  t.verdict(verdict, "Expression and partial indexes");
}
