export default async function check(ctx, t) {
  const subjects = await ctx.subjects('HEAD');
  t.equal(subjects.length, 2, 'There are two commits',
    subjects.length < 2 ? `Expected 2 commits, got ${subjects.length}. Did you run git commit after each git add?` : `Expected 2 commits, got ${subjects.length}.`);
  t.equal(subjects, ['Add README', 'Add app entry point'], 'The messages, oldest first: "Add app entry point", then "Add README"');
  if (subjects.length !== 2) return;
  t.equal(await ctx.files('HEAD~1'), ['src/app.js'], 'The first commit has only src/app.js',
    'The first commit should contain only src/app.js. Stage one file at a time instead of everything.');
  t.equal(await ctx.files('HEAD'), ['README.md', 'src/app.js'], 'The second commit adds README.md');
  const status = await ctx.status();
  t.ok(status.includes('?? notes-to-self.txt'), 'notes-to-self.txt is still untracked',
    'notes-to-self.txt must stay out of every commit (and stay on disk).');
}
