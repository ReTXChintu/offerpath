// State check for "Upsert: INSERT ... ON CONFLICT", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q, sql }) {
      const rows = await q('SELECT page, views FROM page_views ORDER BY page');
      const got = Object.fromEntries(rows.map((r) => [r.page, Number(r.views)]));
      const want = { '/blog': 1, '/home': 10, '/pricing': 4 };
      const ok = Object.keys(want).every((k) => got[k] === want[k]) && rows.length === 3;
      if (!ok) return fail('page_views is now: ' + rows.map((r) => `${r.page}=${r.views}`).join(', ') + '. Expected /blog=1, /home=10, /pricing=4.');
      if (!/on\s+conflict/i.test(sql)) return fail('The numbers are right, but use one INSERT ... ON CONFLICT statement (that is the point of an upsert).');
      return pass('Correct! One atomic statement inserted /blog and updated /pricing.');
    })(ctx);
  t.verdict(verdict, "Upsert: INSERT ... ON CONFLICT");
}
