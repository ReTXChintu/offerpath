export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /\bany\b|\bas\s+\w/), 'No `any` and no `as` casts', 'With a key type parameter, indexing the items needs no cast.');
  const mod = loadTs(ctx, t, ['sortBy']);
  if (!mod) return;
  const products = [{ title: 'Pen', price: 30 }, { title: 'Book', price: 250 }, { title: 'Clip', price: 5 }];
  const before = structuredClone(products);
  eq(t, mod.sortBy(products, 'price').map((p) => p.title), ['Clip', 'Pen', 'Book'], "sortBy(products, 'price') sorts by price");
  eq(t, mod.sortBy(products, 'title').map((p) => p.title), ['Book', 'Clip', 'Pen'], "sortBy(products, 'title') sorts by title");
  eq(t, products, before, 'The original array is unchanged', 'Array sort changes the array in place. Sort a copy.');
  await typeTest(ctx, t, 'Only real keys are allowed', `
const __items = [{ title: 'Pen', price: 30 }];
const __sorted: { title: string; price: number }[] = sortBy(__items, 'price');
// @ts-expect-error
sortBy(__items, 'colour');
`, 'The key should be one of the item type\'s keys.');
}
