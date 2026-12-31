export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const invites = ctx.collection([
    { token: 'k7Qz-directors', team: 'Board of directors' },
    { token: 'p2Lm-interns', team: 'Interns' },
    { team: 'An old invite without a token' },
  ]);
  const { http } = await ctx.serve(mod.createApp({ invites }));
  const send = (body) => http.post('/invites/accept').send(body);

  const good = await send({ token: 'p2Lm-interns' });
  t.equal([good.status, good.body], [200, { team: 'Interns' }], 'A right token joins the team');
  t.status(await send({ token: 'guess' }), 404, 'A wrong token: 404');
  invites.queries.length = 0;
  const attacks = { '{ "$ne": "x" }': { $ne: 'x' }, '{ "$regex": "^k" }': { $regex: '^k' }, '{ "$gt": "" }': { $gt: '' } };
  for (const [name, token] of Object.entries(attacks)) {
    const res = await send({ token });
    t.ok(res.status === 400, `The token ${name} is refused with 400`, res.status === 200 ? `It joined "${res.body.team}" without knowing a token.` : `Expected status 400, got ${res.status}.`);
  }
  const others = [];
  for (const body of [{ token: ['p2Lm-interns'] }, { token: 7 }, { token: '' }, { token: null }, {}]) others.push((await send(body)).status);
  t.equal(others, [400, 400, 400, 400, 400], 'A list, a number, an empty text or nothing: 400');
  t.status(await http.post('/invites/accept'), 400, 'No body at all: 400, not a crash');
  t.equal(invites.queries, [], 'None of these reached the database');
}
