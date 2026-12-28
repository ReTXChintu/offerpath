// notFound(): a real 404 with the segment's not-found.tsx.
export default async function check(ctx, t) {
  const missing = await ctx.get('/exercises/10-errors/notes/999');
  if (ctx.down(missing)) return;
  t.ok(missing.status === 404, '/notes/999 answers HTTP 404', `Got ${missing.status}. Call notFound() when the note is missing.`);
  // In dev the custom not-found UI travels in the RSC payload, so look at the whole response.
  t.ok(missing.text.includes('Note not found'), '/notes/999 shows your not-found.tsx', 'Make not-found.tsx render <h1>Note not found</h1>.');
  const ok = await ctx.get('/exercises/10-errors/notes/1');
  t.ok(ok.status === 200 && ok.html.includes('Buy milk'), '/notes/1 still works (200)', `Got ${ok.status}. Call notFound() only when the note is missing.`);
  ctx.has('app/exercises/10-errors/notes/[id]/page.tsx', [
    [/notFound\s*\(\s*\)/, 'The page calls notFound()', 'Import notFound from next/navigation and call it for a missing note.'],
  ]);
}
