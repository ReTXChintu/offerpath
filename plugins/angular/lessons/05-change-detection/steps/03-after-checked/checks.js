export default async function check(ctx, t) {
  const { Wizard } = await ctx.load('Wizard');
  // One round of change detection, and nothing later: a timer can't be the repair.
  const { value: view, error } = await ctx.attempt(() => ctx.render(Wizard, { atOnce: true }));
  if (error) return t.fail('Angular has nothing to complain about', ctx.describe(error));
  const errors = ctx.errors();
  t.equal(view.text('h1'), 'Profile (step 1)', 'The heading says Profile (step 1) at once', `The heading says "${view.text('h1')}".`);
  t.ok(!errors.length, 'Angular has nothing to complain about', errors[0]);
  t.ok(view.el('app-profile-step input'), 'The profile step is still on the page', 'The step with its field is gone.');
}
