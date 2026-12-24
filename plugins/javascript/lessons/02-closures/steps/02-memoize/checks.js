export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['memoize']);
  if (!mod) return;
  let calls = 0;
  const square = mod.memoize((n) => { calls += 1; return n * n; });
  eq(t, [square(4), square(4), square(5)], [16, 16, 25], 'It returns the right results');
  eq(t, calls, 2, 'fn runs once per argument', `fn ran ${calls} times for the arguments 4, 4, 5. The second 4 should come from the cache.`);
  let zeroCalls = 0;
  const zero = mod.memoize(() => { zeroCalls += 1; return 0; });
  zero('a'); zero('a'); zero('a');
  eq(t, zeroCalls, 1, 'A result of 0 is cached too', `fn ran ${zeroCalls} times for the same argument. A saved 0 is falsy, so a truthy check misses it. Ask the cache whether the key exists.`);
  let keyCalls = 0;
  const kind = mod.memoize((v) => { keyCalls += 1; return typeof v; });
  eq(t, [kind(1), kind('1')], ['number', 'string'], 'The number 1 and the string "1" are different keys', 'kind(1) and kind("1") gave the same answer. Plain object keys turn everything into strings; a Map keeps the key as it is.');
  let other = 0;
  const double = mod.memoize((n) => { other += 1; return n * 2; });
  double(4);
  eq(t, [double(4), other], [8, 1], 'Each memoized function has its own cache');
}
