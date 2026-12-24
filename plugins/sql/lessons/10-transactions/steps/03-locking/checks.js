// State check for "Locking: SELECT ... FOR UPDATE and deadlocks", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q, statements, rolledBack }) {
      const words = statements.map(firstWord);
      if (!words.some((w) => w === 'begin' || w === 'start')) return fail('Start a transaction with BEGIN; (locks live until the transaction ends).');
      if (rolledBack || !words.some((w) => w === 'commit' || w === 'end')) return fail('The transaction was not committed. End with COMMIT;');
      const lockIdx = statements.findIndex((s) => /for\s+(no\s+key\s+)?update/i.test(s) && firstWord(s) === 'select');
      const firstUpdate = words.indexOf('update');
      if (lockIdx === -1) return fail('Lock the rows first with SELECT ... FOR UPDATE.');
      if (firstUpdate !== -1 && lockIdx > firstUpdate) return fail('Lock the rows with SELECT ... FOR UPDATE before you update them.');
      const wrong = await accountsAre(q, { 1: 800, 2: 500, 3: 200 });
      if (wrong) return fail(wrong);
      return pass('Correct! Rows were locked in id order, updated, and the lock was released at COMMIT.');
    })(ctx);
  t.verdict(verdict, "Locking: SELECT ... FOR UPDATE and deadlocks");
}
