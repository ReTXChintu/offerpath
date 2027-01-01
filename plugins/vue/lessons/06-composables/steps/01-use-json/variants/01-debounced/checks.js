export default async function check(ctx, t) {
  const { useDebounced } = await ctx.load('useDebounced');
  const clock = ctx.clock();
  const text = ctx.vue.ref('a');
  const ms = ctx.vue.ref(300);
  const { result, unmount } = await ctx.setup(() => useDebounced(() => text.value, ms));
  const type = async (value) => {
    text.value = value;
    await ctx.settle();
  };
  t.equal(result.value, 'a', 'It starts with the source’s value');
  await type('ab');
  await clock.tick(200);
  await type('abc');
  await clock.tick(299);
  t.equal(result.value, 'a', 'It waits while the source goes on changing');
  await clock.tick(1);
  t.equal(result.value, 'abc', '300 ms after the last change it follows', `It is still "${result.value}".`);
  ms.value = 1000;
  await ctx.settle();
  await type('abcd');
  await clock.tick(999);
  const before = result.value;
  await clock.tick(1);
  t.equal([before, result.value], ['abc', 'abcd'], 'A longer time is used from the next change on');
  await type('abcde');
  await unmount();
  t.equal(clock.waiting(), 0, 'After the component is gone no timer is left', 'A timer is still waiting.');
  const plain = await ctx.setup(() => useDebounced(text, 50));
  await type('z');
  await clock.tick(50);
  t.equal(plain.result.value, 'z', 'A plain ref and a plain number work too');
}
