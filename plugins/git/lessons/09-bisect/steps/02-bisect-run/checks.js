// Shared by both bisect steps (bisect.json: the commit that broke the test).
export default async function check(ctx, t) {
  const { culprit, byHand } = JSON.parse(ctx.step.extra['bisect.json']);
  t.ok(byHand ? ctx.ran(/^git bisect (good|bad)\b/) : ctx.ran(/^git bisect run npm test$/),
    byHand ? 'You marked commits good and bad with git bisect' : 'You let git bisect run npm test do the marking',
    byHand ? 'Use git bisect: start it, mark main bad and v1.0 good, then mark each commit Git checks out.' : 'Start the bisect with the bad and the good commit, then hand it the test with git bisect run npm test.');
  const tagged = await ctx.rev('first-bad');
  if (t.ok(tagged, 'The tag first-bad exists', 'Tag the commit Git names as the first bad one: first-bad.'))
    t.equal(await ctx.subject('first-bad'), culprit, `first-bad is the commit "${culprit}"`,
      `first-bad is on "${await ctx.subject('first-bad')}". After the bisect ends, refs/bisect/bad (or the hash Git printed) is the first bad commit, not always where HEAD is.`);
  t.ok(ctx.state() !== 'bisect', 'The bisect is finished (reset)', 'End the bisect with git bisect reset: it takes you back to main.');
  t.equal(await ctx.branch(), 'main', 'You are back on main');
  t.equal(await ctx.rev('main'), ctx.at('main'), 'main did not change');
}
