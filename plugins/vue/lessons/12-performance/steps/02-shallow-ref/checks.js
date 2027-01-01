export default async function check(ctx, t) {
  const { usePrices } = await ctx.load('usePrices');
  const { isProxy, h } = ctx.vue;
  let store;
  const Page = {
    name: 'Page',
    setup() {
      store = usePrices();
      return () => h('p', `${store.prices.value.map((p) => p.price).join(' ')} / ${store.average.value}`);
    },
  };
  const view = await ctx.render(Page);
  const given = [{ id: 1, price: 10 }, { id: 2, price: 20 }];
  store.replace(given);
  await ctx.settle();
  t.equal(view.text('p'), '10 20 / 15', 'A new list is shown, with its average');
  t.ok(!isProxy(store.prices.value[0]), 'The entries are plain objects', 'prices.value[0] is a proxy: the ref is still deep.');
  store.setPrice(2, 40);
  await ctx.settle();
  t.equal(view.text('p'), '10 40 / 25', 'A single new price is shown, with the new average', `The page still shows "${view.text('p')}".`);
  t.equal(given, [{ id: 1, price: 10 }, { id: 2, price: 20 }], 'The given objects were not changed', 'setPrice wrote into an object that belongs to the caller.');
  t.equal(store.prices.value.map((p) => isProxy(p)), [false, false], 'The entries are still plain after it');
}
