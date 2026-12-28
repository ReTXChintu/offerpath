export default async function check(ctx, t) {
  const B = 'release/2.4';
  if (t.ok((await ctx.tags()).includes('v2.4.1'), 'The tag v2.4.1 exists', 'Create the annotated tag v2.4.1 first.')) {
    t.equal(await ctx.type('v2.4.1'), 'tag', 'v2.4.1 is an annotated tag', 'v2.4.1 is lightweight: delete it and create it with -a and -m.');
    t.equal(await ctx.rev('v2.4.1'), await ctx.rev(B), 'v2.4.1 is on the last commit of release/2.4');
    t.equal(await ctx.out('for-each-ref', '--format=%(contents:subject)', 'refs/tags/v2.4.1'), 'Release 2.4.1', 'Its message is "Release 2.4.1"');
  }
  const branch = await ctx.origin('rev-parse', B);
  t.equal(branch.out, await ctx.rev(B), 'origin has release/2.4 with both new commits', 'Push release/2.4 to origin.');
  const tag = await ctx.origin('cat-file', '-t', 'refs/tags/v2.4.1');
  t.ok(tag.code === 0 && tag.out === 'tag', 'origin has the annotated tag v2.4.1',
    'origin has no tag v2.4.1. A branch push doesn’t send tags: push the tag by its name too.');
}
