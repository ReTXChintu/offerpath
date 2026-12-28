// Shared by the step and its variant (pick.json: the branch, the commits to pick, files that must not come along).
export default async function check(ctx, t) {
  const { branch, picks, notWanted, same } = JSON.parse(ctx.step.extra['pick.json']);
  t.ok(ctx.state() !== 'cherry-pick', 'No cherry-pick is in progress');
  const added = await ctx.subjects(`${ctx.at(branch)}..${branch}`);
  t.equal(added, [...picks].reverse(), `${branch} got ${picks.map((p) => `"${p}"`).join(' and ')}, and nothing else`,
    added.length > picks.length ? `${branch} got ${added.length} commits: ${added.join(', ')}. Pick only the fix${picks.length > 1 ? 'es' : ''}, don't merge main.` : undefined);
  const files = await ctx.files(branch);
  for (const f of notWanted) t.ok(!files.includes(f), `${f} did not come along`, `${f} belongs to a feature on main, not to the release.`);
  t.equal(await ctx.rev('main'), ctx.at('main'), 'main did not change');
  t.equal(await ctx.out('diff', '--name-only', 'main', branch, '--', ...same), '', `${same.join(' and ')} ${same.length > 1 ? 'match' : 'matches'} main (the fix is in)`);
}
