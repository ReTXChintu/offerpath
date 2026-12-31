export default async function check(ctx, t) {
  const { JobCard } = await ctx.load('JobCard');
  const view = await ctx.render(JobCard);
  const state = () => ({
    text: view.text('button.save'),
    saved: view.el('article').classList.contains('saved'),
    pressed: view.el('button.save').getAttribute('aria-pressed'),
    applyDisabled: view.el('button.apply').disabled,
  });
  const before = state();
  t.equal(before.text, 'Save', 'The button says Save at first');
  t.equal(before.pressed, 'false', 'aria-pressed is "false" at first', `aria-pressed is ${JSON.stringify(before.pressed)}. It has no DOM property of that name: use an attribute binding.`);
  t.ok(before.applyDisabled, 'Apply is disabled at first', 'Apply can be pressed although the job is not saved.');
  await view.click('button.save');
  const after = state();
  t.equal(after.text, 'Saved', 'After a click it says Saved', `After a click the button says "${after.text}".`);
  t.ok(after.saved && !before.saved, 'The article has the class "saved" only while it is saved', `class "saved": before the click ${before.saved}, after it ${after.saved}.`);
  t.equal(after.pressed, 'true', 'aria-pressed is "true"');
  t.ok(!after.applyDisabled, 'Apply can be pressed now', 'Apply is still disabled after saving.');
  await view.click('button.save');
  t.equal(state(), before, 'A second click takes it back');
}
