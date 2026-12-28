// Shared by the step and its variant (rebase.json names the branches).
export default async function check(ctx, t) {
  const { branch, onto, subjects } = JSON.parse(ctx.step.extra['rebase.json']);
  t.ok(ctx.state() !== 'rebase', 'No rebase is in progress', 'A rebase is still in progress: finish it or abort it.');
  t.equal(await ctx.rev(onto), ctx.at(onto), `${onto} did not change`,
    `${onto} moved. Rebase the feature branch onto ${onto}, not the other way round: switch to ${branch} first.`);
  const base = await ctx.out('merge-base', branch, onto);
  t.equal(base, ctx.at(onto), `${branch} starts at the latest ${onto} commit`,
    `${branch} still starts from an older commit of ${onto}. Did you rebase it?`);
  t.equal(await ctx.subjects(`${onto}..${branch}`), subjects, `${branch} has its ${subjects.length === 1 ? "commit" : `${subjects.length} commits`} on top, in order`);
  t.equal(Number(await ctx.out('rev-list', '--merges', '--count', `${onto}..${branch}`)), 0, 'No merge commit: the history is a straight line',
    'You merged instead of rebasing: the branch has a merge commit.');
}
