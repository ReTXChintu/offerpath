const notes = (view) =>
  Object.fromEntries(view.all('label').map((l) => [l.textContent.trim(), l.querySelector('input')?.value ?? null]));

export default async function check(ctx, t) {
  const { Notes } = await ctx.load('Notes');
  const view = await ctx.render(Notes);
  view.all('label')[0].querySelector('input').value = 'Ask about remote work';
  const row = view.all('label')[0];
  await view.click('button.sort');
  t.equal(view.texts('label'), ['Lumen', 'Gravity', 'Orbit'], 'Newest first sorts the list');
  const sorted = notes(view);
  t.equal(
    sorted.Orbit,
    'Ask about remote work',
    'After sorting, the note is still beside Orbit',
    `The note is beside ${Object.keys(sorted).find((k) => sorted[k]) ?? 'nobody'}.`,
  );
  await view.click('button.refresh');
  t.equal(
    notes(view).Orbit,
    'Ask about remote work',
    'After a refresh it is still there',
    'The refresh brought new objects, and the rows were built again: the note is gone.',
  );
  t.ok(view.all('label')[0] === row, 'It is the same row in the DOM, moved', 'The row was built again.');
}
