// Shared by the step and its variant (rescue.json: the branch to create and the lost commit's message).
export default async function check(ctx, t) {
  const { branch, subject, file } = JSON.parse(ctx.step.extra['rescue.json']);
  const tip = await ctx.rev(branch);
  if (!t.ok(tip, `The branch ${branch} exists`, `There is no branch ${branch}. Check its name.`)) return;
  t.equal(await ctx.subject(branch), subject, `${branch} points at "${subject}"`,
    `${branch} points at "${await ctx.subject(branch)}". Look in git reflog for the line of "${subject}".`);
  t.ok((await ctx.files(branch)).includes(file), `${file} is back in that branch`);
}
