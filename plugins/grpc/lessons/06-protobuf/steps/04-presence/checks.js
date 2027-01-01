export default async function check(ctx, t) {
  const p = await ctx.protos();
  if (!p) return;
  const mod = await ctx.load(['applyUpdate']);
  if (!mod) return;
  const Update = p.pkg.shop?.v1?.UpdateItem;
  const type = p.type('shop.v1.UpdateItem');
  if (!Update || !type) return t.fail('The message UpdateItem is there', 'Keep the package shop.v1 and the name UpdateItem.');
  const fields = Object.fromEntries(p.messages['shop.v1.UpdateItem'].fields.map((f) => [f.name, f.number]));
  t.equal(fields, { sku: 1, quantity: 2, note: 3 }, 'The fields keep their numbers');

  /** The update through real bytes, with the options every step of the lab uses. */
  const arrive = (update) => {
    const bytes = type.encode(type.fromObject(update)).finish();
    return type.toObject(type.decode(bytes), { longs: String, enums: String, defaults: true, oneofs: true });
  };
  const item = Object.freeze({ sku: 'cola', quantity: 3, note: 'no ice', price: 250 });
  const after = (update) => {
    try {
      return mod.applyUpdate(item, arrive({ sku: 'cola', ...update }));
    } catch (e) {
      return ctx.describe(e);
    }
  };
  const zero = arrive({ sku: 'cola', quantity: 0 });
  const nothing = arrive({ sku: 'cola' });
  t.ok('quantity' in zero && !('quantity' in nothing), 'On the wire, a quantity of 0 and no quantity are different now', `"Set it to 0" arrives as ${ctx.show(zero)}, and "say nothing" as ${ctx.show(nothing)}.`);
  t.equal(after({ quantity: 5 }), { ...item, quantity: 5 }, 'Only the quantity was sent: the note stays');
  t.equal(after({ note: 'extra ice' }), { ...item, note: 'extra ice' }, 'Only the note was sent: the quantity stays', `The item is now ${ctx.show(after({ note: 'extra ice' }))}.`);
  t.equal(after({ quantity: 0 }), { ...item, quantity: 0 }, 'The quantity 0 is a value: it is set', `The item is now ${ctx.show(after({ quantity: 0 }))}.`);
  t.equal(after({ note: '' }), { ...item, note: '' }, 'So is an empty note');
  t.equal(after({}), { ...item }, 'An update without anything changes nothing');
  t.ok(after({ quantity: 1 }) !== item, 'It returns a new item');
}
