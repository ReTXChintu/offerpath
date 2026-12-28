export default async function check(ctx, t) {
  const tags = await ctx.tags();
  if (t.ok(tags.includes('v2.3.0'), 'The tag v2.3.0 exists', 'There is no tag v2.3.0 yet.')) {
    t.equal(await ctx.type('v2.3.0'), 'tag', 'v2.3.0 is an annotated tag',
      'v2.3.0 is a lightweight tag. Delete it (git tag -d v2.3.0) and create it with -a and -m.');
    t.equal(await ctx.subject('v2.3.0'), 'Bump version to 2.3.0', 'v2.3.0 is on "Bump version to 2.3.0"',
      `v2.3.0 is on "${await ctx.subject('v2.3.0')}". Name the commit at the end of the tag command.`);
    t.equal(await ctx.out('for-each-ref', '--format=%(contents:subject)', 'refs/tags/v2.3.0'), 'Release 2.3.0', 'Its message is "Release 2.3.0"');
  }
  if (t.ok(tags.includes('deployed'), 'The tag deployed exists', 'There is no tag deployed. Make a lightweight tag on HEAD.')) {
    t.equal(await ctx.type('deployed'), 'commit', 'deployed is a lightweight tag');
    t.equal(await ctx.rev('deployed'), await ctx.rev('HEAD'), 'deployed is on the last commit');
  }
}
