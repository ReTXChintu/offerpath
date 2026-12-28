// useActionState: server-side validation, an error shown, pending.
export default async function check(ctx, t) {
  ctx.has('app/exercises/15-action-state/NoteForm.tsx', [
    [/useActionState\s*(<[^>]*>)?\s*\(/, 'NoteForm uses useActionState', 'Import useActionState from react and call it with saveNote and an empty object.'],
    [/action=\{\s*formAction\s*\}/, 'The form uses the action from the hook', 'Set the form\'s action to the second value the hook returns.'],
    [/disabled=\{\s*pending\s*\}/, 'The button is disabled while pending', 'Set disabled to the pending flag.'],
    [/role=["']alert["']/, 'Errors go in <p role="alert">', 'Show state.error in a paragraph with role="alert".'],
  ]);
  ctx.has('app/exercises/15-action-state/actions.ts', [
    [/revalidatePath\s*\(/, 'saveNote calls revalidatePath(...)', 'After saving, revalidate the page path.'],
  ]);
  const short = await ctx.postForm('/exercises/15-action-state', { title: 'ab' });
  if (short.error) {
    t.fail('The form posts to a Server Action', 'Connect the form: its action must be the one useActionState returns.');
    return;
  }
  t.ok(short.html.includes('Title must be at least 3 characters'), 'A 2-letter title shows "Title must be at least 3 characters"', 'Return { error: … } from saveNote for a short title and render state.error.');
  const title = `valid-${ctx.uid()}`;
  const ok = await ctx.postForm('/exercises/15-action-state', { title });
  t.ok(ok.html.includes('Saved!'), 'A valid title shows "Saved!"', 'Return { message: "Saved!" } after saving and render state.message.');
  const after = await ctx.get('/exercises/15-action-state');
  t.ok((ctx.testid(after.html, 'notes') ?? '').includes(title), 'A valid title is saved and listed', 'Call addNote(title) and revalidatePath with the page path.');
  t.ok(!(ctx.items(after.html, 'notes') ?? []).includes('ab'), 'The short title was not saved', 'Return the error before calling addNote.');
}
