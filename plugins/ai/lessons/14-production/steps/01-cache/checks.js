export default async function check(ctx, t) {
  const mod = await ctx.load(['createCache']);
  if (!mod) return;
  let embedded = 0;
  const embed = async (text) => { embedded += 1; return ctx.embed(text); };
  const acme = { tenantId: 'acme', promptVersion: 'v3' };
  const fresh = () => mod.createCache({ embed, threshold: 0.92, ttlMs: 60 * 60_000 });
  const cache = fresh();
  const set = (q, a, scope = acme, c = cache) => ctx.until(c.set(scope, q, a));
  const get = async (q, scope = acme, c = cache) => { embedded = 0; const r = await ctx.until(c.get(scope, q)); return r.error ? `threw: ${ctx.describe(r.error)}` : r.value; };

  const saved = await set('How do I cancel my plan?', 'Under Settings, Plan [1].');
  if (!ctx.finished(t, saved, 'It saves an answer')) return;
  t.equal(await get('How do I cancel my plan?'), 'Under Settings, Plan [1].', 'The same question: the saved answer');
  t.equal([await get('  how do I  cancel my plan ?!'), embedded], ['Under Settings, Plan [1].', 0], 'Other spaces, capitals and marks at the end: still an exact hit, without embedding', `It called embed ${embedded} times.`);
  t.equal(await get('I want to quit my subscription'), 'Under Settings, Plan [1].', 'The same question in other words: a similar hit');
  t.equal(await get('How do I renew my plan?'), null, '"How do I renew my plan?" is near, but another question: nothing');

  t.equal(await get('How do I cancel my plan?', { ...acme, tenantId: 'globex' }), null, 'Another customer asks the same: nothing', 'An answer made from Acme’s documents was shown to Globex.');
  t.equal(embedded, 0, 'And with nothing in that scope, nothing is embedded');
  t.equal(await get('How do I cancel my plan?', { ...acme, promptVersion: 'v4' }), null, 'A new version of the prompt: nothing, or you would never see its answers');

  await set('What does E-4012 mean?', 'The calendar connection expired [1].');
  t.equal(await get('What does E-4013 mean?'), null, 'E-4013 instead of E-4012: nothing, although the vectors are the same', 'The user got the explanation of another error code.');
  t.equal(await get('E-4012: what does that mean, please?'), 'The calendar connection expired [1].', 'The same code in other words: a hit');
  await set('Can I get a refund after 30 days?', 'No [1].');
  t.equal([await get('Can I get a refund after 20 days?'), await get('Can I get a refund after some days?')], [null, null], '30 days, 20 days and "some days" are three questions');

  const best = fresh();
  await set('How long does a refund take to arrive?', 'worse', acme, best);
  await set('How long does it take to refund', 'better', acme, best);
  t.equal(await get('How long does the refund take?', acme, best), 'better', 'Two similar entries: the most similar one counts');
  await ctx.clock.advance(59 * 60_000);
  t.equal(await get('How do I cancel my plan?'), 'Under Settings, Plan [1].', 'After 59 minutes it is still there');
  await ctx.clock.advance(2 * 60_000);
  t.equal([await get('How do I cancel my plan?'), await get('I want to quit my subscription')], [null, null], 'After an hour it is gone, for exact and similar questions');
  await set('How do I cancel my plan?', 'New: ask support [1].');
  t.equal(await get('How do I cancel my plan?'), 'New: ask support [1].', 'A new answer to an old question replaces it');
}
