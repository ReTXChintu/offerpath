// State check for "Round 2: Delete duplicates, keep the first", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q }) {
      const rows = await q('SELECT id FROM newsletter ORDER BY id');
      const ids = rows.map((r) => Number(r.id)).join(',');
      if (ids === '1,2,4,6,8,10') return pass('Correct! 6 rows left, the first of each email kept.');
      return fail(`Remaining ids: ${ids || '(none)'}. Expected 1,2,4,6,8,10 (the lowest id of each email, ignoring case).`);
    })(ctx);
  t.verdict(verdict, "Round 2: Delete duplicates, keep the first");
}
