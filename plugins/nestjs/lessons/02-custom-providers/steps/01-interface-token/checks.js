export default async function check(ctx, t) {
  const { ApplicationsModule, NOTIFIER } = ctx.load('ApplicationsModule', 'NOTIFIER');
  const { http } = await ctx.app(ApplicationsModule);
  t.pass('The app starts');
  const res = await http.post('/jobs/7/apply');
  t.equal(res.body, { jobId: '7', notified: 'email: Applied to job 7' }, 'POST /jobs/7/apply notifies by email');

  const sent = [];
  const other = await ctx.app(ApplicationsModule, {
    quiet: true,
    override: (b) => b.overrideProvider(NOTIFIER).useValue({ send: (m) => (sent.push(m), `chat: ${m}`) }),
  });
  await other.http.post('/jobs/8/apply');
  t.equal(
    sent,
    ['Applied to job 8'],
    'Another notifier under NOTIFIER is used instead',
    'The check put a chat notifier under the NOTIFIER token, but the service did not call it. Is the service injected by that token?',
  );
}
