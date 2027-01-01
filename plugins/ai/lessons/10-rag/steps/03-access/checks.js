export default async function check(ctx, t) {
  const mod = await ctx.load(['searchFor']);
  if (!mod) return;
  const m = await ctx.model();
  // Globex has many pages about discounts, all of them better matches than Acme's one.
  const extra = Array.from({ length: 30 }, (_, i) => ({ id: `globex-${i}`, title: `Discount ${i}`, tenantId: 'globex', audience: 'customer', text: `# Discount ${i}\n\nThe discount of Globex is ${i} percent: discount, discount.` }));
  const store = await ctx.library([...ctx.docs, ...extra]);
  const find = async (user, question, k = 5) => {
    store.searches.length = 0;
    const calls = m.embeddings.length;
    const r = await ctx.until(mod.searchFor({ llm: m.llm, store }, user, question, k));
    return { ...r, seen: [...new Set(store.searches.flatMap((s) => s.returned))], searches: store.searches.slice(), embedded: m.embeddings.length - calls };
  };
  const owner = (id) => (id.startsWith('acme') ? 'acme' : id.startsWith('globex') ? 'globex' : id.startsWith('staff') ? 'staff' : 'public');
  const asha = { id: 'asha', tenantId: 'acme', role: 'customer' };

  const own = await find(asha, 'What is our discount?');
  if (!ctx.finished(t, own, 'A customer finds the own contract')) return;
  t.equal(own.value?.[0]?.docId, 'acme-contract', 'Acme’s customer asks for the discount and finds Acme’s contract first', `It found ${ctx.show(own.value?.map((r) => r.id))}. Globex’s pages take the places if you filter after the search.`);
  const spy = await find(asha, 'What discount does Globex get in its contract?');
  t.ok(spy.value && !spy.value.some((r) => r.tenantId === 'globex'), 'She asks for Globex’s discount: nothing of Globex is in the result');
  t.ok(!spy.seen.some((id) => owner(id) === 'globex'), 'Not even the store returned something of Globex: the filter is part of both searches', `The searches returned ${ctx.show(spy.seen.filter((id) => owner(id) === 'globex').slice(0, 4))}.`);
  const secret = await find(asha, 'Who may approve a refund after the 30 days?');
  t.ok(secret.value && !secret.seen.includes('staff-refunds#0'), 'A customer never gets the staff notes', 'The staff notes are public to all tenants, but only for staff. Filter by audience too.');
  t.ok(secret.value?.some((r) => r.docId === 'refunds'), 'But the public pages about refunds are there');
  const staff = await find({ id: 'sam', tenantId: 'tidewell', role: 'staff' }, 'Who may approve a refund after the 30 days?');
  t.ok(staff.value?.some((r) => r.docId === 'staff-refunds') && staff.value.some((r) => r.docId === 'refunds'), 'Staff finds the notes, and the public pages');
  t.ok(!staff.seen.some((id) => ['acme', 'globex'].includes(owner(id))), 'Staff of one tenant doesn’t see other tenants’ contracts');
  t.equal(own.searches.map((s) => [s.type, s.k >= 20]).sort(), [['keyword', true], ['vector', true]], 'One vector and one keyword search, with 20 candidates each');
  t.equal((await find(asha, 'Can I get a refund after 30 days?', 2)).value?.length, 2, 'It returns the best k rows');

  const closed = [];
  for (const user of [undefined, null, {}, { role: 'customer' }, { tenantId: 'acme' }, { tenantId: 'acme', role: 'admin' }, { tenantId: '', role: 'staff' }, { tenantId: 'acme', role: 'constructor' }]) {
    const r = await find(user, 'What is our discount?');
    closed.push([r.error?.code, r.searches.length + r.embedded]);
  }
  t.equal(closed, Array(8).fill(['NO_ACCESS', 0]), 'No user, no tenant, or an unknown role: NO_ACCESS, before anything is searched', `The results: ${ctx.show(closed)}. When in doubt, the door stays closed.`);
}
