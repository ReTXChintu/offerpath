export default async function check(ctx, t) {
  const { DeadlineBadge, NOW, WARN_DAYS } = await ctx.load('DeadlineBadge', 'NOW', 'WARN_DAYS');
  const { InjectionToken } = ctx.ng.core;
  t.ok(NOW instanceof InjectionToken && WARN_DAYS instanceof InjectionToken, 'NOW and WARN_DAYS are injection tokens');
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
  const badge = async (deadline, providers) => {
    ctx.reset();
    return (await ctx.render(DeadlineBadge, { inputs: { deadline }, providers })).text();
  };
  t.equal([await badge(day(2)), await badge(day(5))], ['urgent', 'ok'], 'Without any provider: the real clock, and 3 days');
  t.equal([typeof ctx.inject(NOW), ctx.inject(WARN_DAYS)], ['function', 3], 'The defaults come from the tokens');
  const now = { provide: NOW, useValue: () => Date.parse('2030-06-01') };
  t.equal(
    [await badge('2030-06-03', [now]), await badge('2030-06-08', [now])],
    ['urgent', 'ok'],
    'With another NOW, the badge lives in 2030',
    'The badge does not use the provided NOW.',
  );
  t.equal(
    await badge('2030-06-08', [now, { provide: WARN_DAYS, useValue: 10 }]),
    'urgent',
    'With WARN_DAYS at 10, a week ahead is urgent',
    'The badge does not use the provided WARN_DAYS.',
  );
}
