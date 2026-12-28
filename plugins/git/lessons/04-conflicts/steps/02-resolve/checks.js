// Shared by the step and its variant: the file and its resolved text come from resolve.json.
export default async function check(ctx, t) {
  const { file, branch, expected } = JSON.parse(ctx.step.extra['resolve.json']);
  const state = ctx.state();
  t.ok(state !== 'merge', 'The merge is finished',
    'The merge is still in progress. After git add, finish it with git commit.');
  const unmerged = await ctx.unmerged();
  if (unmerged.length) t.fail('No file is still in conflict', `Still in conflict: ${[...new Set(unmerged.map((l) => l.split('\t')[1]))].join(', ')}. Resolve it, then git add it.`);
  const parents = await ctx.parents('main');
  if (!t.equal(parents?.length, 2, 'main ends with a merge commit', 'main has no merge commit yet. Did the merge finish?')) return;
  t.equal(parents[1], ctx.at(branch), `Its second parent is ${branch}`);
  const text = await ctx.show('main', file);
  t.ok(!/^(<{7}|={7}|>{7})/m.test(text ?? ''), 'No conflict markers were committed',
    `${file} in the merge commit still has <<<<<<<, ======= or >>>>>>> lines. Delete them.`);
  t.equal(text, expected, `${file} has the resolved text`);
  t.ok(await ctx.clean(), 'Nothing is left uncommitted');
}
