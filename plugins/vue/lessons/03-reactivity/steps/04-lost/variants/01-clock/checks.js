export default async function check(ctx, t) {
  const { TimerPage } = await ctx.load('TimerPage');
  const clock = ctx.clock();
  const view = await ctx.render(TimerPage);
  t.equal(view.text('p'), '0 s, stopped', 'It starts at 0, stopped');
  await view.click('.start');
  t.equal(view.text('p'), '0 s, running', 'Start says running');
  await clock.tick(3000);
  t.equal(view.text('p'), '3 s, running', 'Three seconds later it shows 3');
  await view.click('.stop');
  await clock.tick(3000);
  t.equal(view.text('p'), '3 s, stopped', 'Stop keeps the seconds');
  await view.click('.start');
  await clock.tick(1000);
  await view.click('.reset');
  await clock.tick(2000);
  t.equal(view.text('p'), '0 s, stopped', 'Reset goes back to 0 and stops');
  await view.click('.start');
  await clock.tick(2000);
  t.equal(view.text('p'), '2 s, running', 'After a reset it can be started again');
}
