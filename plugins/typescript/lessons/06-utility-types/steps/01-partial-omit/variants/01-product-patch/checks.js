export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['applyPatch']);
  if (!mod) return;
  const product = { sku: 'PEN-1', title: 'Pen', price: 30, tags: ['office'] };
  const before = structuredClone(product);
  const updated = mod.applyPatch(product, { price: 25 });
  eq(t, updated, { ...before, price: 25 }, 'The patch is applied');
  t.ok(updated !== product, 'It returns a new object', 'You returned the same object. Return a new one.');
  eq(t, product, before, 'The original product is unchanged', 'The product passed in was changed. Copy it instead.');
  await typeTest(ctx, t, 'A patch may have only some fields', `
declare const __p: Product;
applyPatch(__p, { title: 'Blue pen' });
`, 'Every field of the patch should be optional.');
  await typeTest(ctx, t, 'A patch can\'t change the sku', `
declare const __p2: Product;
// @ts-expect-error
applyPatch(__p2, { sku: 'X' });
`, 'Remove sku from ProductPatch.');
}
