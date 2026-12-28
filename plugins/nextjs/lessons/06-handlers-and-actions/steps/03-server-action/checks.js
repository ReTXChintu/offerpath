// A Server Action on a form, submitted without JavaScript.
export default async function check(ctx, t) {
  ctx.has('app/exercises/14-server-actions/actions.ts', [
    [/^\s*["']use server["']/, 'actions.ts starts with "use server"', 'Keep "use server" as the first line.'],
    [/revalidatePath\s*\(/, 'createNote calls revalidatePath(...)', 'After adding, call revalidatePath with the page path so it shows fresh data.'],
  ]);
  ctx.has('app/exercises/14-server-actions/page.tsx', [
    [/action=\{\s*createNote\s*\}/, 'The form uses action={createNote}', 'Pass the Server Action itself to the form\'s action prop.'],
  ]);
  const title = `note-${ctx.uid()}`;
  const post = await ctx.postForm('/exercises/14-server-actions', { title });
  if (post.error === 'no-action' || post.error === 'no-form') {
    t.fail('The form posts to a Server Action', 'The form has no Server Action yet: set its action to createNote.');
    return;
  }
  if (ctx.down(post)) return;
  const after = await ctx.get('/exercises/14-server-actions');
  const notes = ctx.testid(after.html, 'notes') ?? '';
  t.ok(notes.includes(title), 'Submitting the form without JavaScript adds the note', `The list shows "${notes.slice(0, 90)}". Read the title from the form data and call addNote.`);
  const count = (ctx.items(after.html, 'notes') ?? []).length;
  await ctx.postForm('/exercises/14-server-actions', { title: '   ' });
  const again = ctx.items((await ctx.get('/exercises/14-server-actions')).html, 'notes') ?? [];
  t.ok(again.length === count, 'An empty title adds nothing', `The list grew from ${count} to ${again.length} notes. Trim the title and return early when it is empty.`);
}
