// A dynamic route handler: params is a Promise; 404 for a missing note.
const B = '/exercises/13-route-handlers/api/notes';

export default async function check(ctx, t) {
  ctx.has('app/exercises/13-route-handlers/api/notes/[id]/route.ts', [
    [/await\s+params/, 'GET awaits params', 'Await params before reading the id.'],
  ]);
  const one = await ctx.get(`${B}/1`);
  if (ctx.down(one)) return;
  let json = null;
  try {
    json = JSON.parse(one.text);
  } catch {
    /* not JSON */
  }
  t.ok(one.status === 200, 'GET /api/notes/1 answers 200', `Got ${one.status}: ${one.text.slice(0, 100)}`);
  t.ok(json?.id === '1' && json?.title === 'First note', 'GET /api/notes/1 answers the note', `The body was ${one.text.slice(0, 100)}.`);
  const none = await ctx.get(`${B}/999`);
  t.ok(none.status === 404, 'GET /api/notes/999 answers 404', `Got ${none.status}. A missing note is "not found".`);
  t.ok(/"error"\s*:\s*"not found"/.test(none.text), 'The 404 body is { error: "not found" }', `The body was ${none.text.slice(0, 100)}.`);
}
