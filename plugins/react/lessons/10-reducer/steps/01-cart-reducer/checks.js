const deepFreeze = (o) => {
  Object.freeze(o);
  for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
  return o;
};

function run(reduce, state, action) {
  try {
    return { value: reduce(deepFreeze(structuredClone(state)), action) };
  } catch (error) {
    return { error };
  }
}

export default async function check(ctx, t) {
  const m = await ctx.load();
  const reduce = m.cartReducer;
  if (typeof reduce !== 'function') return t.fail('cartReducer is exported', 'Export a function named cartReducer.');
  const book = { id: 'b1', name: 'Book' };
  const pen = { id: 'p1', name: 'Pen' };
  const empty = { items: [] };
  const one = { items: [{ id: 'b1', name: 'Book', qty: 1 }] };
  const two = { items: [{ id: 'b1', name: 'Book', qty: 2 }, { id: 'p1', name: 'Pen', qty: 1 }] };
  const added = run(reduce, empty, { type: 'add', item: book });
  t.equal(added.value, one, 'add puts a new item in with qty 1', added.error ? `It threw: ${added.error.message}. The old state is frozen in this check: build a new object instead of pushing into it.` : undefined);
  t.equal(run(reduce, one, { type: 'add', item: book }).value, { items: [{ id: 'b1', name: 'Book', qty: 2 }] }, 'add on an item already there adds 1 to qty');
  t.equal(run(reduce, two, { type: 'remove', id: 'b1' }).value, { items: [{ id: 'p1', name: 'Pen', qty: 1 }] }, 'remove takes the item out');
  t.equal(run(reduce, two, { type: 'setQty', id: 'p1', qty: 5 }).value, { items: [{ id: 'b1', name: 'Book', qty: 2 }, { id: 'p1', name: 'Pen', qty: 5 }] }, 'setQty changes the quantity');
  t.equal(run(reduce, two, { type: 'setQty', id: 'b1', qty: 0 }).value, { items: [{ id: 'p1', name: 'Pen', qty: 1 }] }, 'setQty to 0 removes the item');
  t.equal(run(reduce, two, { type: 'clear' }).value, empty, 'clear empties the cart');
  const unknown = run(reduce, two, { type: 'checkout' });
  t.ok(unknown.error instanceof Error, 'An unknown action throws an Error', 'An unknown action type should throw, so a typo in an action fails loudly.');
  const { render, screen } = ctx.rtl;
  render(<m.default products={[book, pen]} />);
  await ctx.user.click(screen.getByRole('button', { name: 'Add Book' }));
  await ctx.user.click(screen.getByRole('button', { name: 'Add Book' }));
  await ctx.user.click(screen.getByRole('button', { name: 'Add Pen' }));
  t.equal(screen.queryAllByRole('listitem').map((li) => li.textContent), ['Book × 2', 'Pen × 1'], 'Cart shows the items and quantities');
  const clear = screen.queryByRole('button', { name: 'Clear' });
  if (!clear) return t.fail('Cart has a Clear button', 'Add a Clear button that dispatches the clear action.');
  await ctx.user.click(clear);
  t.equal(screen.queryAllByRole('listitem').length, 0, 'Clear empties the list');
}
