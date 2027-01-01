export default async function check(ctx, t) {
  const { exportAll } = await ctx.load(['exportAll']);
  const { admin, wire } = ctx;
  // Ten events share each moment, so a page often ends in the middle of them.
  const events = Array.from({ length: 1730 }, (_, i) => ({ id: `e-${String(i).padStart(4, '0')}`, created: new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 10) * 60_000).toISOString(), state: 'new' }));
  const mappings = { properties: { id: { type: 'keyword' }, created: { type: 'date' }, state: { type: 'keyword' } } };
  await ctx.create('events', { mappings, settings: { number_of_shards: 2 } }, events);

  const seen = [];
  const sizes = [];
  let batch = 0;
  wire.reset();
  const count = await ctx.call('exportAll runs', () =>
    exportAll(ctx.client, async (docs) => {
      sizes.push(docs.length);
      seen.push(...docs);
      // Meanwhile, others are at work: old events go, new ones come, some change.
      if (++batch === 1) {
        await admin.bulk({ refresh: true, operations: [...events.slice(0, 40), ...events.slice(1600, 1620)].map((e) => ({ delete: { _index: 'events', _id: e.id } })) });
        await ctx.fill('events', [
          ...Array.from({ length: 30 }, (_, i) => ({ id: `late-${i}`, created: i % 2 ? '2025-12-31T00:00:00Z' : '2026-02-01T00:00:00Z', state: 'new' })),
          ...events.slice(900, 950).map((e) => ({ ...e, state: 'done' })),
        ]);
      }
    }),
  );
  const ids = seen.map((d) => d?.id);
  const missing = events.filter((e) => !ids.includes(e.id));
  t.ok(sizes.length > 1 && Math.max(...sizes) <= 500, 'At most 500 documents at a time', `The batches have ${sizes.slice(0, 6).join(', ')} documents.`);
  t.ok(!missing.length, 'Every event from the start arrives', `${missing.length} events are missing, the first one is ${missing[0]?.id} (created ${missing[0]?.created}).`);
  t.equal(ids.length - new Set(ids).size, 0, 'None arrives twice', `${ids.length - new Set(ids).size} documents came more than once.`);
  t.equal(ids.filter((id) => String(id).startsWith('late')), [], 'Events added later are left out');
  t.ok(seen.every((d) => d.state === 'new'), 'Changed events arrive as they were at the start', 'An event arrived in the state it got during the export.');
  t.ok(seen.every((d, i) => i === 0 || d.created >= seen[i - 1].created), 'Oldest first', 'The events are not in the order of "created".');
  t.equal(count, 1730, 'It returns the number of documents');
  const searches = wire.sent(/_search$/);
  t.ok(searches.every((r) => !(r.body?.from > 0)), 'No page is reached with "from"', 'With "from", every page is more expensive than the one before, and it ends at 10,000.');
  const open = () => wire.sent(/POST .*_pit$/).length - wire.sent('DELETE /_pit').filter((r) => r.status === 200).length;
  t.equal(open(), 0, 'The point in time is closed at the end', 'A point in time is still open.');

  const failed = await ctx.attempt(() => exportAll(ctx.client, async () => { throw new Error('disk full'); }));
  t.ok(failed.error?.message === 'disk full', 'An error of onBatch reaches the caller', failed.error ? `Another error came out: ${failed.message}` : 'exportAll swallowed it.');
  t.equal(open(), 0, 'And the point in time is closed then, too', 'After an error, the point in time stays open until it expires.');
}
