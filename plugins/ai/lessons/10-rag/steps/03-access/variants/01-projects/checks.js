export default async function check(ctx, t) {
  const mod = await ctx.load(['searchDocs']);
  if (!mod) return;
  const m = await ctx.model();
  const store = ctx.store();
  const row = (id, projectId, text, status = 'published') => ({ id, projectId, status, text, vector: ctx.embed(text) });
  await store.upsert([
    row('apollo', 'p1', 'The budget of Apollo is 40,000. Payments are monthly.'),
    row('apollo-draft', 'p1', 'Draft: the budget of Apollo may double. Payments change.', 'draft'),
    row('zeus', 'p2', 'The budget of Zeus is 90,000. Payments are weekly.'),
    row('handbook', 'company', 'Every budget needs an invoice for all payments.'),
  ]);
  const rights = { asha: ['p1'], ben: ['p2'], cleo: [] };
  const members = { projectsOf: async (id) => { if (id === 'down') throw Object.assign(new Error('The directory is down.'), { code: 'DOWN' }); return rights[id] ?? []; } };
  const find = async (session) => {
    store.searches.length = 0;
    const r = await ctx.until(mod.searchDocs({ llm: m.llm, store, members }, session, 'What is the budget, and when are payments?', 5));
    return { ...r, ids: r.value?.map?.((x) => x.id).sort(), seen: [...new Set(store.searches.flatMap((s) => s.returned))].sort(), searches: store.searches.length };
  };
  const asha = await find({ userId: 'asha' });
  if (!ctx.finished(t, asha, 'A member finds the project’s documents')) return;
  t.equal(asha.ids, ['apollo', 'handbook'], 'Asha is in Apollo: its published page and the company’s, no draft and nothing of Zeus');
  t.equal([asha.seen, asha.searches], [['apollo', 'handbook'], 2], 'The filter is in both searches: the store returned nothing else');
  t.equal((await find({ userId: 'cleo' })).seen, ['handbook'], 'Cleo is in no project: only the company’s page', 'An empty list of projects must not mean "no filter".');
  rights.asha = ['p2'];
  t.equal((await find({ userId: 'asha' })).ids, ['handbook', 'zeus'], 'Asha changes the project: the next search knows it');
  const nobody = [await find({}), await find(undefined)];
  t.equal(nobody.map((r) => [r.error?.code, r.searches]), [['NO_ACCESS', 0], ['NO_ACCESS', 0]], 'Nobody is signed in: NO_ACCESS, and no search');
  const down = await find({ userId: 'down' });
  t.equal([down.error?.code, down.searches], ['DOWN', 0], 'The rights can’t be read: the error goes through, and nothing is searched', 'When you don’t know what somebody may see, the answer is nothing, not everything.');
}
