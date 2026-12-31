export default async function check(ctx, t) {
  const mod = await ctx.load(['syncDocument']);
  if (!mod) return;
  const m = await ctx.model();
  const store = ctx.store();
  const chunk = (n, text, more = {}) => ({ id: `refunds#${n}`, docId: 'refunds', tenantId: 'public', audience: 'customer', text, ...more });
  const sync = async (chunks, docId = 'refunds') => {
    const before = m.embeddings.length;
    const r = await ctx.until(mod.syncDocument({ llm: m.llm, store }, docId, chunks));
    const calls = m.embeddings.slice(before);
    return { ...r, calls: calls.length, texts: calls.flatMap((c) => c.input), sizes: calls.map((c) => c.input.length) };
  };
  const ids = () => store.rows().filter((r) => r.docId === 'refunds').map((r) => r.id).sort();
  const v1 = [chunk(0, 'You can ask for a refund within 30 days.'), chunk(1, 'The bank needs 5 to 7 days.'), chunk(2, 'Yearly plans are refunded in part.')];
  await store.upsert([{ id: 'cancel#0', docId: 'cancel', text: 'Cancel under Settings.', vector: ctx.embed('Cancel under Settings.'), hash: 'x' }]);

  const first = await sync(v1);
  if (!ctx.finished(t, first, 'The first import works')) return;
  t.equal([first.value, first.texts.length, ids()], [{ embedded: 3, removed: 0 }, 3, ['refunds#0', 'refunds#1', 'refunds#2']], 'The first import embeds all 3 chunks and stores them');
  const row = store.rows().find((r) => r.id === 'refunds#1');
  t.ok(row?.tenantId === 'public' && row.text === v1[1].text && ctx.show(row.vector) === ctx.show(ctx.embed(v1[1].text)), 'Each row has its own vector, its text and its metadata', `The row: ${ctx.show({ ...row, vector: '…' })}`);

  const same = await sync(v1);
  t.equal([same.value, same.calls], [{ embedded: 0, removed: 0 }, 0], 'The same document again: nothing is embedded, not even a call with an empty list', same.error ? `It threw: ${ctx.describe(same.error)}` : `${same.texts.length} texts were embedded in ${same.calls} calls.`);
  const changed = await sync([v1[0], chunk(1, 'The bank needs 3 days.'), v1[2]]);
  t.equal([changed.value, changed.texts], [{ embedded: 1, removed: 0 }, ['The bank needs 3 days.']], 'One sentence changed: only that chunk is embedded');
  t.equal(store.rows().find((r) => r.id === 'refunds#1')?.vector, ctx.embed('The bank needs 3 days.'), 'Its row has the new vector');
  const staff = await sync([v1[0], chunk(1, 'The bank needs 3 days.', { audience: 'staff' }), v1[2]]);
  t.equal([staff.calls, store.rows().find((r) => r.id === 'refunds#1')?.audience], [0, 'staff'], 'The text is the same, but now it is for staff only: no embedding, and the row is updated', 'If you skip rows with an unchanged text, a page that became internal stays public.');
  const moved = await sync([chunk(0, 'New: ask in the app.'), chunk(1, v1[0].text)]);
  t.equal([moved.value, moved.texts, ids()], [{ embedded: 1, removed: 1 }, ['New: ask in the app.'], ['refunds#0', 'refunds#1']], 'A new first chunk moves the others: only it is embedded, and the row that is left over is removed');

  const before = ctx.show(store.rows().map((r) => [r.id, r.text]));
  m.replyEmbeddings({ fail: 503 });
  const failed = await sync([chunk(0, 'Something quite different.')]);
  t.equal([failed.error?.status, ctx.show(store.rows().map((r) => [r.id, r.text]))], [503, before], 'Embedding fails: the error goes through, and the old version is still complete', 'Embed first, and change the store afterwards.');

  const big = await sync(Array.from({ length: 230 }, (_, i) => chunk(i, `Rule number ${'abcdefghij'[i % 10]}${'klmnopqrst'[Math.floor(i / 10) % 10]}${i}.`)));
  t.ok(big.value?.embedded === 230 && Math.max(...big.sizes) <= 100 && big.calls <= 12, '230 chunks: embedded in batches of at most 100 texts', big.error ? `It threw: ${ctx.describe(big.error)}` : `The calls had ${ctx.times(big.sizes).replace(' ms', '')} texts.`);
  const gone = await sync([]);
  t.equal([gone.value, ids(), gone.calls], [{ embedded: 0, removed: 230 }, [], 0], 'The document was deleted: all its rows go');
  t.equal(store.rows().map((r) => r.id), ['cancel#0'], 'Other documents are untouched');
}
