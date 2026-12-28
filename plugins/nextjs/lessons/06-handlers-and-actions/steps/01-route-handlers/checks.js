// GET and POST in route.ts, with the right status codes.
const B = '/exercises/13-route-handlers/api/notes';

export default async function check(ctx, t) {
  const list = await ctx.get(B);
  if (ctx.down(list)) return;
  let arr = null;
  try {
    arr = JSON.parse(list.text);
  } catch {
    /* not JSON */
  }
  t.ok(list.status === 200 && Array.isArray(arr), 'GET answers 200 and a JSON array', `Got ${list.status}: ${list.text.slice(0, 100)}`);
  t.ok(Array.isArray(arr) && arr.some((n) => n.title === 'First note'), 'GET includes the first note', 'Return every note from getNotes().');
  const empty = await ctx.postJson(B, {});
  t.ok(empty.status === 400 && typeof empty.json?.error === 'string', 'POST {} answers 400 with { error }', `Got ${empty.status}: ${empty.text.slice(0, 100)}. A missing title is the client's mistake: 400.`);
  const blank = await ctx.postJson(B, { title: '   ' });
  t.ok(blank.status === 400, 'POST with a blank title answers 400', `Got ${blank.status}. Trim the title before checking it.`);
  const title = `check-${ctx.uid()}`;
  const good = await ctx.postJson(B, { title });
  t.ok(good.status === 201, 'POST { title } answers 201 Created', `Got ${good.status}: ${good.text.slice(0, 100)}`);
  t.ok(good.json?.title === title && good.json?.id, 'POST answers the new note (id and title)', `The body was ${good.text.slice(0, 100)}.`);
  const after = await ctx.get(B);
  t.ok(after.text.includes(title), 'The new note is in the next GET', 'Add the note to the store with addNote.');
}
