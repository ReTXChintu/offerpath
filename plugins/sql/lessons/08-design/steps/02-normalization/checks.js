// State check for "Normalization (1NF, 2NF, 3NF) and when to denormalize", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q }) {
      for (const t of ['students', 'courses', 'enrollments']) {
        if (!(await tableExists(q, t))) return fail(`Table "${t}" does not exist yet.`);
      }
      const cols = async (t) => (await q(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, [t])).map((r) => r.column_name);
      const ec = await cols('enrollments');
      const bad = ec.filter((c) => /name|email|title|teacher/.test(c));
      if (bad.length) return fail(`enrollments should only link a student and a course. Move ${bad.join(', ')} to the table it depends on.`);
      const cc = await cols('courses');
      if (!cc.includes('teacher') || !cc.includes('title')) return fail('courses needs the columns title and teacher (teacher depends on the course: 3NF).');
      const sc = await cols('students');
      if (!sc.includes('email') || !sc.includes('name')) return fail('students needs the columns name and email.');
      const fks = await q(`SELECT confrelid::regclass::text AS ref FROM pg_constraint WHERE conrelid = 'enrollments'::regclass AND contype = 'f'`);
      const refs = fks.map((r) => r.ref);
      if (!refs.includes('students') || !refs.includes('courses')) return fail('enrollments needs foreign keys to students and to courses.');
      const keys = await q(`SELECT array_length(conkey, 1) AS n FROM pg_constraint WHERE conrelid = 'enrollments'::regclass AND contype IN ('p', 'u')`);
      if (!keys.some((k) => Number(k.n) === 2)) return fail('enrollments needs PRIMARY KEY (student_id, course_id), so a student can enrol in a course only once.');
      const n = async (t) => Number((await q(`SELECT COUNT(*) AS n FROM ${t}`))[0].n);
      const [s, c, e] = [await n('students'), await n('courses'), await n('enrollments')];
      if (s !== 3 || c !== 3 || e !== 7) return fail(`Row counts: students ${s}, courses ${c}, enrollments ${e}. Expected 3, 3, 7. Did you copy the data with INSERT ... SELECT DISTINCT?`);
      const back = await q(`
        SELECT COUNT(*) AS n FROM enrollments en
        JOIN students s ON s.id = en.student_id
        JOIN courses c  ON c.id = en.course_id
        JOIN flat_enrollments f ON f.student_email = s.email AND f.course_title = c.title
                               AND f.student_name = s.name AND f.teacher = c.teacher`);
      if (Number(back[0].n) !== 7) return fail('Joining the new tables back together does not give the original 7 rows. Check the enrollment ids.');
      return pass('Correct! Each fact is stored once, and joining the three tables rebuilds the original data.');
    })(ctx);
  t.verdict(verdict, "Normalization (1NF, 2NF, 3NF) and when to denormalize");
}
