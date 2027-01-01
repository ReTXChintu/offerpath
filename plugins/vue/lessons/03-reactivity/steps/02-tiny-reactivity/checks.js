export default async function check(ctx, t) {
  const { reactive, effect } = await ctx.load('reactive', 'effect');
  t.ok(!/from\s*['"]vue['"]/.test(ctx.code), 'Vue is not imported', 'Write the two functions yourself: Vue’s own would hide the idea.');
  const state = reactive({ price: 20, amount: 3, note: '' });
  let total = 0;
  let runs = 0;
  effect(() => {
    runs += 1;
    total = state.price * state.amount;
  });
  t.equal([runs, total], [1, 60], 'The effect runs at once');
  state.amount = 4;
  t.equal([runs, total], [2, 80], 'A new amount runs it again', `After amount = 4 the effect ran ${runs} times, and the total is ${total}.`);
  state.price = 10;
  t.equal([runs, total], [3, 40], 'So does a new price');
  state.note = 'cheap';
  t.equal(runs, 3, 'Writing what it never read doesn’t run it');
  state.price = 10;
  t.equal(runs, 3, 'Writing the same value doesn’t run it');
  t.equal([state.note, Object.keys(state).length], ['cheap', 3], 'The proxy still behaves like the object');

  const other = reactive({ price: 1 });
  const seen = [];
  effect(() => void seen.push(`first ${other.price}`));
  effect(() => void seen.push(`second ${other.price}`));
  seen.length = 0;
  runs = 0;
  other.price = 2;
  t.equal(seen, ['first 2', 'second 2'], 'Both effects that read a property run');
  t.equal(runs, 0, 'The same key of another object is not mixed up');
  void other.price;
  state.price = 11;
  t.equal(runs, 1, 'A read outside an effect registers nobody');
}
