export default async function check(ctx, t) {
  const { InterviewCountdown, Clock } = await ctx.load('InterviewCountdown', 'Clock');
  const time = ctx.clock();
  const view = await ctx.render(InterviewCountdown);
  const clock = ctx.inject(Clock);
  const during = async (ms) => {
    const before = clock.asked;
    await time.tick(ms);
    return clock.asked - before;
  };
  await view.click('button');
  t.equal(await during(3000), 3, 'After Start the clock is asked once a second');
  t.equal(view.text('p'), '3597 seconds', 'The page counts down');
  await view.click('button');
  const twice = await during(3000);
  t.equal(twice, 3, 'After a second click it is still once a second', `After two clicks the clock was asked ${twice} times in 3 seconds.`);
  view.destroy();
  const after = await during(5000);
  t.equal(after, 0, 'Nobody asks after the component is gone', `The component is gone, and the clock was still asked ${after} times in 5 seconds.`);
}
