// Shared by the step and its variant (stash.json: your branch, the work in progress to get back, the fix for main).
export default async function check(ctx, t) {
  const { branch, file, wip, untracked, fix } = JSON.parse(ctx.step.extra['stash.json']);
  t.equal(await ctx.subject('main'), fix.subject, `main has the commit "${fix.subject}"`);
  t.equal(await ctx.show('main', fix.file), fix.text, `${fix.file} on main has the fix`);
  const added = await ctx.count(`${ctx.at('main')}..main`);
  t.ok(added <= 1, 'Only the fix was added to main',
    `main got ${added} new commits. Did your work in progress end up committed on main?`);
  for (const f of [file, untracked?.file].filter(Boolean))
    t.equal(await ctx.show('main', f), await ctx.show(ctx.at('main'), f), `Your unfinished ${f} did not land on main`,
      `${f} on main changed. Your work in progress belongs on ${branch}, saved in a stash.`);
  t.equal(await ctx.rev(branch), ctx.at(branch), `${branch} has no new commit`,
    `Your work in progress was committed on ${branch}. Stash it instead.`);
  t.equal(await ctx.branch(), branch, `You are back on ${branch}`);
  t.equal(ctx.read(file), wip, `Your work in ${file} is back`, `${file} should have your unfinished change again. Did you get the stash back?`);
  if (untracked) t.ok(ctx.ran(/^git stash\b.*(\s-[a-zA-Z]*u|--include-untracked|\s-[a-zA-Z]*a\b|--all)/), `The stash included the new file ${untracked.file}`,
    `Stash with the option that includes untracked files, so ${untracked.file} is saved too (an untracked file otherwise follows you to main, where it is easy to commit by mistake).`);
  if (untracked) t.equal(ctx.read(untracked.file), untracked.text, `The new file ${untracked.file} is back too`,
    `${untracked.file} is missing. A plain stash leaves new files alone: include untracked files when you stash.`);
  t.equal(await ctx.stash(), [], 'The stash list is empty', 'A stash is still saved. Pop it instead of apply, so it leaves the list.');
}
