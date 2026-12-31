import { EventEmitter2 } from '@nestjs/event-emitter';

export default async function check(ctx, t) {
  const { AppModule, ApplicationsService, ApplicationSentEvent, MailService, StatsService } = ctx.load(
    'AppModule', 'ApplicationsService', 'ApplicationSentEvent', 'MailService', 'StatsService',
  );
  const { http, get } = await ctx.app(AppModule);
  const res = await http.post('/jobs/7/apply');
  const waited = get(MailService).sent.length > 0;
  t.equal(res.body, { jobId: '7' }, 'POST /jobs/7/apply answers');
  t.ok(!waited, 'The answer doesn’t wait for the mail', 'The mail takes 400 ms, and it had gone out before the answer came.');
  t.equal(get(StatsService).count, 1, 'The statistics heard about it');
  await ctx.sleep(500);
  t.equal(get(MailService).sent, ['7'], 'The mail goes out a moment later');
  t.status(await http.post('/jobs/bad/apply'), 201, 'A mail that fails doesn’t break the answer');
  await ctx.sleep(500);
  t.equal(get(StatsService).count, 2, 'and the statistics still count it');

  const emitted = [];
  const alone = await ctx.attempt(() =>
    ctx.testing({
      providers: [ApplicationsService, { provide: EventEmitter2, useValue: { emit: (...args) => emitted.push(args) } }],
    }),
  );
  if (alone.error)
    return t.fail('ApplicationsService depends on the emitter only', `The check gave it nothing but an EventEmitter2. ${alone.error.message}`);
  await alone.value.get(ApplicationsService).apply('9');
  t.ok(
    emitted.length === 1 && emitted[0][0] === 'application.sent' && emitted[0][1] instanceof ApplicationSentEvent && emitted[0][1].jobId === '9',
    'It emits application.sent with an ApplicationSentEvent',
    `Expected one emit of "application.sent" with an ApplicationSentEvent for job 9, got ${JSON.stringify(emitted)}.`,
  );
}
