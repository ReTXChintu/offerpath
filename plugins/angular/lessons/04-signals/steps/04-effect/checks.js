export default async function check(ctx, t) {
  const { LetterEditor, Drafts } = await ctx.load('LetterEditor', 'Drafts');
  const clock = ctx.clock();
  const view = await ctx.render(LetterEditor);
  const { saved } = ctx.inject(Drafts);
  await clock.tick(1000);
  saved.length = 0; // saving the first, empty text is allowed
  await view.type('textarea', 'Dear');
  await clock.tick(300);
  await view.type('textarea', 'Dear team');
  await clock.tick(499);
  t.equal([...saved], [], 'Nothing is saved while the writing goes on', `Saved too early: ${saved.join(', ')}.`);
  await clock.tick(1);
  t.equal([...saved], ['Dear team (for Asha)'], '500 ms after the last change the newest text is saved, once');
  view.component.reviewer.set('Ravi');
  await clock.tick(1000);
  t.equal(saved.length, 1, 'A new reviewer alone saves nothing', 'Changing the reviewer saved the letter again: the effect depends on it.');
  await view.type('textarea', 'Dear Ravi');
  await clock.tick(500);
  t.equal(saved[1], 'Dear Ravi (for Ravi)', 'The next save has the new reviewer');
  await view.type('textarea', 'Dear nobody');
  view.destroy();
  await clock.tick(1000);
  t.equal(saved.length, 2, 'Nothing is saved after the editor is gone', 'A timer was still running after the component was destroyed, and saved.');
}
