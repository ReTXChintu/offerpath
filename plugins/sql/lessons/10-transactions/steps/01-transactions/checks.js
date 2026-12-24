// State check for "Transactions and ACID", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q, statements, rolledBack }) {
      const words = statements.map(firstWord);
      if (!words.some((w) => w === 'begin' || w === 'start')) return fail('Wrap the two updates in a transaction: start with BEGIN;');
      if (rolledBack || !words.some((w) => w === 'commit' || w === 'end')) return fail('The transaction was not committed. End with COMMIT;');
      const wrong = await accountsAre(q, { 1: 700, 2: 800, 3: 0 });
      if (wrong) return fail(wrong);
      return pass('Correct! Both updates were committed together: all or nothing.');
    })(ctx);
  t.verdict(verdict, "Transactions and ACID");
}
