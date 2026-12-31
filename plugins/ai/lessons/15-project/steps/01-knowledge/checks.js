export default async function check(ctx, t) {
  const mod = await ctx.load(['ingest', 'retrieve']);
  if (!mod) return;
  const m = await ctx.model();
  const store = ctx.store();
  const deps = { llm: m.llm, store };
  const load = async (docs) => { const n = m.embeddings.length; const r = await ctx.until(mod.ingest(deps, docs)); return { ...r, calls: m.embeddings.slice(n).map((c) => c.input.length) }; };
  const find = async (user, question, k = 4) => { store.searches.length = 0; const r = await ctx.until(mod.retrieve(deps, user, question, k)); return { ...r, docs: r.value?.map?.((x) => x.docId), seen: [...new Set(store.searches.flatMap((s) => s.returned))], searches: store.searches.slice() }; };
  const total = ctx.chunks().length;

  const first = await load(ctx.docs);
  if (!ctx.finished(t, first, 'The first import works')) return;
  t.equal([first.value, store.rows().length], [{ chunks: total, embedded: total, removed: 0 }, total], `The first import embeds and stores all ${total} chunks`);
  const again = await load(ctx.docs);
  t.equal([again.value, again.calls], [{ chunks: total, embedded: 0, removed: 0 }, []], 'The same documents again: no embedding call at all', again.error ? `It threw: ${ctx.describe(again.error)}` : `The calls had ${again.calls.join(', ')} texts.`);
  const changed = ctx.docs.filter((d) => d.id !== 'export').map((d) => (d.id === 'password' ? { ...d, text: '# Reset your password\n\nThe link in the email works for 30 minutes.' } : d.id === 'api-limits' ? { ...d, audience: 'staff' } : d));
  const next = await load(changed);
  t.equal(next.value, { chunks: total - 2, embedded: 1, removed: 2 }, 'One text changed and lost a section, one document is gone: 1 embedded, 2 removed');
  t.equal(store.rows().find((r) => r.docId === 'api-limits')?.audience, 'staff', 'A document that is now for staff only is updated, although its text is the same');
  m.replyEmbeddings({ fail: 500 });
  const rows = store.rows().length;
  const failed = await load([{ ...ctx.docs[0], text: 'Something new.' }]);
  t.equal([failed.error?.status, store.rows().length], [500, rows], 'Embedding fails: the error goes through, and the store is unchanged');
  await load(ctx.docs);

  const asha = { tenantId: 'acme', role: 'customer' };
  const top = async (q, user = asha) => (await find(user, q)).value?.[0]?.id;
  t.equal([await top('How do I get my money back?'), await top('What does E-4012 mean?'), await top('What is our discount?')].map((id) => id?.split('#')[0]), ['refunds', 'error-codes', 'acme-contract'], 'By meaning, by code, and from the own contract: the right document is first');
  t.ok((await find(asha, 'What does E-4012 mean?', 3)).value?.some((x) => x.text.includes('E-4012')), 'The section about exactly this code is among the best 3', 'The vector search alone finds the other codes, and its score for this one is below the limit. The keyword search has it.');
  const spy = await find(asha, 'What discount does Globex have, and who may approve a refund after 30 days?');
  t.ok(spy.value?.length > 0 && !spy.seen.some((id) => id.startsWith('globex') || id.startsWith('staff')), 'Neither search returns Globex’s contract or the staff notes', `The searches returned ${ctx.show(spy.seen)}.`);
  t.ok((await find({ tenantId: 'tidewell', role: 'staff' }, 'Who may approve a refund after the 30 days?')).docs?.includes('staff-refunds'), 'Staff find the staff notes');
  t.equal([(await find(asha, 'Can I bring my dog?')).value, (await find(asha, 'Do you have an office in Berlin?')).value], [[], []], 'Questions from another world find nothing', 'Drop the vector hits that are below MIN_SCORE. There are always some "nearest" rows.');
  t.equal((await find(asha, 'Can I get a refund after 30 days?', 2)).value?.length, 2, 'It returns the best k');
  const closed = [];
  for (const user of [undefined, { role: 'customer' }, { tenantId: 'acme', role: 'owner' }]) { const r = await find(user, 'refund'); closed.push([r.error?.code, r.searches.length]); }
  t.equal(closed, Array(3).fill(['NO_ACCESS', 0]), 'No user, no tenant or an unknown role: NO_ACCESS, and no search');
}
