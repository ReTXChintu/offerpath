export default async function check(ctx, t) {
  if (uses(ctx.code, /\.\s*(flat|flatMap)\s*\(/)) {
    t.fail('No built-in flat', 'Write it yourself, without the built-in flat or flatMap.');
    return;
  }
  const mod = loadOrFail(ctx, t, ['flatten']);
  if (!mod) return;
  const input = [1, [2, [3, [4, [5]]]], 6];
  const copy = structuredClone(input);
  eq(t, mod.flatten(input), [1, 2, 3, 4, 5, 6], 'Everything is flattened by default');
  t.ok(same(input, copy), 'The input is not changed');
  eq(t, mod.flatten(input, 1), [1, 2, [3, [4, [5]]], 6], 'flatten(arr, 1) flattens one level', 'With depth 1, only the first level of nesting goes away. Go one level less deep with each recursive call.');
  eq(t, mod.flatten(input, 2), [1, 2, 3, [4, [5]], 6], 'flatten(arr, 2) flattens two levels');
  eq(t, mod.flatten([[], [[]], 'ab', { a: [1] }]), ['ab', { a: [1] }], 'Empty arrays vanish; strings and objects stay as they are');
}
