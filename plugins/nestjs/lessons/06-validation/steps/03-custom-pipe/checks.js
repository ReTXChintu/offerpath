export default async function check(ctx, t) {
  const { AppModule, JobIdPipe } = ctx.load('AppModule', 'JobIdPipe');
  const { http } = await ctx.app(AppModule);
  t.equal((await http.get('/jobs/JOB-42')).body, { id: 42, title: 'Job number 42' }, 'GET /jobs/JOB-42 gives the handler the number 42');
  t.equal((await http.delete('/jobs/job-7')).body, { removed: 7 }, 'DELETE /jobs/job-7 works too, in lower case');
  for (const bad of ['42', 'JOB-', 'JOB-4x', 'XJOB-42']) {
    const res = await http.get(`/jobs/${bad}`);
    t.ok(
      res.status === 400 && res.body.message === 'id must look like JOB-42',
      `GET /jobs/${bad} is refused with the message`,
      `Expected status 400 with "id must look like JOB-42", got ${res.status} ${JSON.stringify(res.body)}.`,
    );
  }
  t.equal(new JobIdPipe().transform('JOB-0010'), 10, 'The pipe works on its own: JOB-0010 is 10');
}
