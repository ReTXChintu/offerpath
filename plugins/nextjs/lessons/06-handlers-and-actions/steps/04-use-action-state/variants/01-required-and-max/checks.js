// useActionState with other rules: required and at most 40 characters.
export default async function check(ctx, t) {
  ctx.has('app/exercises/15-action-state/NoteForm.tsx', [
    [/useActionState\s*(<[^>]*>)?\s*\(/, 'NoteForm uses useActionState', 'Import useActionState from react and call it with saveNote and an empty object.'],
    [/disabled=\{\s*pending\s*\}/, 'The button is disabled while pending', 'Set disabled to the pending flag.'],
  ]);
  const empty = await ctx.postForm('/exercises/15-action-state', { title: '   ' });
  if (empty.error) {
    t.fail('The form posts to a Server Action', 'Connect the form: its action must be the one useActionState returns.');
    return;
  }
  t.ok(empty.html.includes('Title is required'), 'An empty title shows "Title is required"', 'Trim the title and return that error when it is empty.');
  const long = 'x'.repeat(41);
  const tooLong = await ctx.postForm('/exercises/15-action-state', { title: long });
  t.ok(tooLong.html.includes('Title must be at most 40 characters'), 'A 41-character title shows "Title must be at most 40 characters"', 'Return that error for a title longer than 40 characters.');
  const title = `ok-${ctx.uid()}-${'y'.repeat(30)}`.slice(0, 40);
  const ok = await ctx.postForm('/exercises/15-action-state', { title });
  t.ok(ok.html.includes('Saved!'), 'A 40-character title is saved ("Saved!")', 'Exactly 40 characters is allowed: only longer titles fail.');
  const list = ctx.items((await ctx.get('/exercises/15-action-state')).html, 'notes') ?? [];
  t.ok(list.includes(title), 'The valid title is in the list', 'Call addNote and revalidatePath after validating.');
  t.ok(!list.includes(long), 'The long title was not saved', 'Return the error before calling addNote.');
}
