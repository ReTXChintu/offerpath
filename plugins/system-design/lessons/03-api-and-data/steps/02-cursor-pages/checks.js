export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['listPage']);
  if (!mod) return;
  const base = [
    { id: 1, createdAt: 100 }, { id: 2, createdAt: 200 }, { id: 3, createdAt: 200 },
    { id: 4, createdAt: 300 }, { id: 5, createdAt: 400 }, { id: 6, createdAt: 500 },
    { id: 7, createdAt: 500 },
  ];
  const ids = (page) => (page && page.items ? page.items.map((c) => c.id) : page);
  const copy = structuredClone(base);
  const p1 = attempt(() => mod.listPage(base, { limit: 3 }));
  if (p1.error) return t.fail('listPage runs', `It threw: ${describeError(p1.error)}`);
  eq(t, ids(p1.value), [7, 6, 5], 'The first page is newest first, ties by id', 'Sort by createdAt descending, then id descending for equal times.');
  t.ok(same(base, copy), 'comments is not changed', 'Sort a copy, not the array you were given.');
  const c1 = p1.value && p1.value.nextCursor;
  t.ok(typeof c1 === 'string' && c1.length > 0, 'There is a string nextCursor after the first page', `Expected a string, got ${show(c1)}.`);
  if (typeof c1 !== 'string') return;

  // Walk all pages without changes: every item once.
  const seen = [...ids(p1.value)];
  let cur = c1;
  for (let i = 0; i < 5 && cur; i++) {
    const p = mod.listPage(base, { limit: 3, cursor: cur });
    seen.push(...ids(p));
    cur = p.nextCursor;
  }
  eq(t, seen, [7, 6, 5, 4, 3, 2, 1], 'Walking every page gives each comment once, in order');
  t.ok(cur === null, 'The last page has nextCursor null', `After the last page nextCursor should be null, got ${show(cur)}.`);

  // A new comment arrives between page 1 and page 2.
  const grown = [...base, { id: 8, createdAt: 600 }];
  const p2 = mod.listPage(grown, { limit: 3, cursor: c1 });
  eq(t, ids(p2), [4, 3, 2], 'A new comment between two page loads doesn\'t repeat an item', ids(p2)[0] === 5 ? 'Comment 5 came back on page 2: with an offset, the new comment pushed everything down by one. Keep the last item\'s time and id in the cursor instead.' : undefined);

  // Exactly a full last page: nextCursor null.
  const exact = mod.listPage(base.slice(0, 3), { limit: 3 });
  eq(t, exact.nextCursor, null, 'A page that ends exactly at the last item has nextCursor null', 'Only return a cursor when more items are left after this page.');
  eq(t, mod.listPage([], { limit: 5 }), { items: [], nextCursor: null }, 'An empty list gives no items and no cursor');
}
