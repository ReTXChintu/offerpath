export default async function check(ctx, t) {
  const mod = await ctx.load(['saveReading', 'readingsBetween']);
  if (!mod) return;
  const s = await ctx.storage();
  const table = await s.newTable('readings');
  const day = Date.parse('2026-01-05T00:00:00Z');
  const at = (h) => new Date(day + h * 3_600_000);
  const saved = await ctx.watch(async () => {
    // Not in the order of time, two devices, and hours over midnight.
    for (const h of [9, 10, 2, 23, 11, 25]) await mod.saveReading(table, { deviceId: 'd-1', at: at(h), value: h });
    for (const h of [9, 10]) await mod.saveReading(table, { deviceId: 'd-10', at: at(h), value: -h });
    await mod.saveReading(table, { deviceId: "o'brien", at: at(9), value: 7 });
  });
  if (!ctx.finished(t, saved, 'saveReading stores readings')) return;
  t.equal((await s.rows('readings')).length, 9, 'saveReading stores nine readings');
  const again = await ctx.attempt(() => mod.saveReading(table, { deviceId: 'd-1', at: at(9), value: 99 }));
  if (ctx.finished(t, again, 'Saving the same reading again works'))
    t.equal((await s.rows('readings')).length, 9, 'Saving the same reading again works, and makes no second row');

  const r = await ctx.watch(() => mod.readingsBetween(table, 'd-1', at(2), at(23)));
  if (!ctx.finished(t, r, 'readingsBetween gives the range')) return;
  t.equal(r.value, [{ at: at(2), value: 2 }, { at: at(9), value: 99 }, { at: at(10), value: 10 }, { at: at(11), value: 11 }], 'readingsBetween gives this device’s readings, oldest first, with the start and without the end');
  const filters = r.requests.map((x) => x.query.$filter ?? '');
  t.ok(filters.length > 0 && filters.every((f) => /PartitionKey eq '/.test(f)), 'Azure reads one partition', filters.some(Boolean) ? `The filter was: ${filters[0]}` : 'The query had no filter: Azure sent the whole table, and Node threw most of it away.');
  t.ok(filters.every((f) => (f.match(/RowKey (ge|gt|le|lt) '/g) ?? []).length >= 2), 'And in it only the range', 'The filter does not limit the RowKey on both sides, so the whole partition is read.');
  const quote = await ctx.watch(() => mod.readingsBetween(table, "o'brien", at(0), at(24)));
  if (ctx.finished(t, quote, 'A device called o’brien works too')) t.equal(quote.value.map((x) => x.value), [7], 'A device called o’brien works too');
}
