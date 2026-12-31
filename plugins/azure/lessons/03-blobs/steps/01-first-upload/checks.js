export default async function check(ctx, t) {
  const mod = await ctx.load(['saveInvoice', 'listInvoices']);
  if (!mod) return;
  const s = await ctx.storage();
  const first = { id: 'inv-7', year: 2026, customer: 'Café Asha', total: '₹1200' };
  const all = [first, { id: 'inv-8', year: 2026, customer: 'Bilal', total: '₹90' }, { id: 'inv-1', year: 2025, customer: 'Old', total: '₹5' }];
  const saved = await ctx.watch(async () => {
    for (const i of all) await mod.saveInvoice(s.blobs, i);
  });
  if (!ctx.finished(t, saved, 'saveInvoice works, also when the container is already there')) return;
  t.equal(await s.names('invoices'), ['2025/inv-1.json', '2026/inv-7.json', '2026/inv-8.json'], 'The blobs are named <year>/<id>.json');
  t.equal(await s.json('invoices', '2026/inv-7.json'), first, 'The JSON can be read again, with ₹ and é in it');
  const props = await s.blobs.getContainerClient('invoices').getBlobClient('2026/inv-7.json').getProperties().catch(() => null);
  t.ok(/^application\/json\b/.test(props?.contentType ?? ''), 'The content type is application/json', `It is ${props?.contentType ?? 'missing'}.`);

  await s.put('invoices', '20260/x.json', '{}');
  const listed = await ctx.watch(() => mod.listInvoices(s.blobs, 2026));
  if (!ctx.finished(t, listed, 'listInvoices works')) return;
  const size = (i) => Buffer.byteLength(JSON.stringify(i));
  t.equal(listed.value, [{ name: '2026/inv-7.json', size: size(first) }, { name: '2026/inv-8.json', size: size(all[1]) }], 'listInvoices(2026) gives name and size of the two invoices of 2026');
  t.ok(listed.requests.every((r) => r.query.prefix), 'The server does the filtering', 'The whole container was listed and filtered in Node. With a million invoices that is 200 requests.');
}
