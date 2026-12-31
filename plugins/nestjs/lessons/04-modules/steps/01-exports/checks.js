export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule');
  const { http } = await ctx.app(AppModule);
  t.pass('The app starts');
  t.status(await http.post('/applications').send({ email: 'asha@example.com' }), 201, 'POST /applications works');
  await http.post('/applications').send({ email: 'ravi@example.com' });
  const res = await http.get('/mail/sent');
  t.equal(
    res.body,
    { count: 2 },
    'Both modules share one MailService',
    `Two mails were sent, but MailModule counts ${res.body?.count}. ApplicationsModule has a MailService of its own.`,
  );
}
