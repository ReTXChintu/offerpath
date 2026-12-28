// Shared by the step and its variant (squash.json: the branch, its base, the commits to keep, the new message).
export default async function check(ctx, t) {
  const { branch, base, keep, subject } = JSON.parse(ctx.step.extra['squash.json']);
  const subjects = await ctx.subjects(`${base}..${branch}`);
  t.equal(subjects, [subject, ...keep], `${branch}: ${keep.length ? `"${subject}" on top of ${keep.map((k) => `"${k}"`).join(', ')}` : `one commit, "${subject}"`}`,
    subjects.length > keep.length + 1 ? `Expected ${keep.length + 1} commit(s) after ${base}, got ${subjects.length}: ${subjects.join(', ')}.` : undefined);
  t.equal(await ctx.out('rev-parse', `${branch}^{tree}`), await ctx.out('rev-parse', `${ctx.at(branch)}^{tree}`),
    'The files are exactly as before', 'The files changed: squashing should keep every change of the commits.');
  t.equal(await ctx.rev(base), ctx.at(base), `${base} did not change`);
  t.equal(await ctx.branch(), branch, `You are on ${branch}`);
  t.ok(await ctx.clean(), 'Nothing is left uncommitted', `git status shows: ${(await ctx.status()).join(', ')}`);
}
