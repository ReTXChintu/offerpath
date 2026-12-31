export default async function check(ctx, t) {
  const host = ctx.functions();
  if (!(await ctx.load([]))) return;
  const problem = (r) => (r.error ? `The handler threw: ${ctx.describe(r.error)}` : `It answered ${r.status} ${r.body.slice(0, 120)}`);
  const post = (body, more = {}) => host.http('POST', '/api/files', { body, key: host.key, ...more });

  const made = await post({ name: 'trip.mp4' });
  if (!t.equal(made.status, 201, 'POST /api/files answers 201', made.status === 404 ? 'It answered 404: no function takes a POST on the route "files".' : problem(made))) return;
  t.ok(made.json?.name === 'trip.mp4' && typeof made.json?.id === 'string' && made.json.id, 'With the file and its new id as JSON', `The body was ${made.body.slice(0, 200)}`);
  t.equal(made.headers.location, `/api/files/${made.json?.id}`, 'The Location header has the address of the file');
  t.ok(host.invocations[0]?.logs.length > 0, 'It logs a line through the context', 'Nothing came through context.log. console.log is not tied to the invocation.');
  const second = await post({ name: 'trip.mp4' });
  t.ok(second.json?.id !== made.json?.id, 'Each file gets an id of its own');
  t.equal((await post({ name: 'x' }, { key: undefined })).status, 401, 'Without the function key, POST answers 401', 'Anybody can create files: look at the authLevel.');

  const bad = { 'not JSON': 'name=x', 'no name': {}, 'an empty name': { name: '' }, null: 'null' };
  const answers = {};
  for (const [what, body] of Object.entries(bad)) {
    const r = await post(body);
    answers[what] = r.status === 400 && r.json?.error ? 400 : `${r.status}${r.status === 400 ? ' without an error text' : ''}`;
  }
  t.equal(answers, { 'not JSON': 400, 'no name': 400, 'an empty name': 400, null: 400 }, 'A bad body is answered with 400 and an error', `This came back: ${ctx.show(answers)}.`);

  const got = await host.http('GET', `/api/files/${made.json?.id}`);
  t.equal([got.status, got.json], [200, made.json], 'GET /api/files/{id} gives the file, without a key', problem(got));
  const none = await host.http('GET', '/api/files/nope');
  t.ok(none.status === 404 && none.json?.error, 'An unknown id is answered with 404 and an error', problem(none));
}
