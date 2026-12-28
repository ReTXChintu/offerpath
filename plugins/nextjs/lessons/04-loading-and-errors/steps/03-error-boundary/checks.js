// error.tsx: a client error boundary with retry().
const USE_CLIENT = /^\s*["']use client["']/;

export default async function check(ctx, t) {
  ctx.has('app/exercises/10-errors/error.tsx', [
    [USE_CLIENT, 'error.tsx starts with "use client"', 'Error boundaries must be Client Components: make "use client" the first line.'],
    [/export\s+default/, 'error.tsx has a default export', 'Export the boundary component as the default export.'],
    [/\bretry\s*\(\s*\)|\breset\s*\(\s*\)/, 'The button calls retry()', 'Take retry from the props and call it in the button\'s onClick.'],
    [/Something went wrong/, 'It shows "Something went wrong"', 'Render a heading with the text Something went wrong.'],
    [/Try again/, 'It has a "Try again" button', 'Add a button with the text Try again.'],
  ]);
  const r = await ctx.get('/exercises/10-errors/boom');
  if (ctx.down(r)) return;
  t.ok(r.status === 500, '/boom still fails on the server (500)', `Got ${r.status}. The boom page must keep throwing; the boundary shows the error, it doesn't hide it.`);
  const notes = await ctx.get('/exercises/10-errors/notes/1');
  t.ok(notes.status === 200, 'The notes pages still work with your error.tsx', `Got ${notes.status} for /notes/1. Look at the dev server output below.`);
}
