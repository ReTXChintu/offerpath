export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['plan']);
  if (!mod) return;
  const seen = [];
  mod.plan((x) => seen.push(x));
  eq(t, [...seen], ['now'], "During the call: only 'now'", "Right after plan() returns, only 'now' should be logged. The others belong in a queue.");
  await Promise.resolve();
  await Promise.resolve();
  eq(t, [...seen], ['now', 'micro'], "After the microtasks: 'now', 'micro'", "After the microtask queue runs, 'micro' should be there and 'macro' not yet. Put 'micro' in a microtask and 'macro' in a timer.");
  await settle();
  eq(t, seen, ['now', 'micro', 'macro'], "In the end: 'now', 'micro', 'macro'");
}
