export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['editDraft']);
  if (!mod) return;
  const invoice = {
    number: 'INV-7',
    issuedAt: new Date('2026-12-01T10:00:00Z'),
    customer: { name: 'Acme', tags: ['vip'] },
    lines: [{ item: 'Hosting', qty: 1, price: 40 }],
  };
  const draft = mod.editDraft(invoice);
  eq(t, draft, invoice, 'The draft has the same data');
  draft.lines[0].qty = 3;
  draft.lines.push({ item: 'Domain', qty: 1, price: 10 });
  draft.customer.tags.push('late payer');
  draft.issuedAt.setUTCFullYear(2030);
  eq(t, invoice.lines, [{ item: 'Hosting', qty: 1, price: 40 }], 'Editing the draft lines leaves the original alone', 'Changing draft.lines also changed invoice.lines: they are the same array. Make a deep copy.');
  eq(t, invoice.customer.tags, ['vip'], 'Nested arrays are copied too');
  eq(t, invoice.issuedAt.getUTCFullYear(), 2026, 'The original date is not changed');
  t.ok(draft.issuedAt instanceof Date, 'issuedAt is still a Date in the draft', 'issuedAt is not a Date any more. The JSON trick turns dates into strings.');
}
