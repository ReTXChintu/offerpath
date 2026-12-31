export default async function check(ctx, t) {
  const { AppModule, Db, Mailer } = ctx.load('AppModule', 'Db', 'Mailer');
  const { http, get } = await ctx.app(AppModule);
  const db = get(Db);
  t.status(await http.post('/jobs/1/apply'), 201, 'Applying to a job with free places works');
  t.equal(db.tables, { applications: [{ jobId: '1' }], places: { 1: 1, 2: 0 } }, 'Both writes are saved');
  t.equal(get(Mailer).sent.length, 1, 'One mail went out');

  t.status(await http.post('/jobs/2/apply'), 409, 'Applying to a full job is refused');
  t.equal(
    db.tables.applications,
    [{ jobId: '1' }],
    'The refused application is not saved',
    db.tables.applications.length > 1
      ? 'The application for job 2 is still in the table. Is every write inside the transaction, through its own client?'
      : undefined,
  );
  t.equal(get(Mailer).sent.length, 1, 'No mail for the refused application');

  // A failure at commit time: everything in the callback worked, and still nothing is saved.
  const real = db.transaction.bind(db);
  db.transaction = (work) => real(async (tx) => {
    await work(tx);
    throw new Error('commit failed');
  });
  await http.post('/jobs/1/apply');
  t.equal(db.tables, { applications: [{ jobId: '1' }], places: { 1: 1, 2: 0 } }, 'When the commit fails, neither write stays');
  t.equal(get(Mailer).sent.length, 1, 'and no mail went out before it', 'The mail was sent although the transaction failed at the end. Send it after the transaction.');
}
