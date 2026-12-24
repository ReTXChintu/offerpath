export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['curry']);
  if (!mod) return;
  const add3 = (a, b, c) => a + b + c;
  const c = mod.curry(add3);
  const tryIt = (label, f) => { const r = attempt(f); return r.error ? `threw ${r.error.name}` : r.value; };
  eq(t, tryIt('', () => c(1)(2)(3)), 6, 'c(1)(2)(3) is 6');
  eq(t, tryIt('', () => c(1, 2)(3)), 6, 'c(1, 2)(3) is 6', 'Passing two arguments at once did not work. Collect however many arguments each call brings.');
  eq(t, tryIt('', () => c(1)(2, 3)), 6, 'c(1)(2, 3) is 6');
  eq(t, tryIt('', () => c(1, 2, 3)), 6, 'c(1, 2, 3) is 6');
  const add1 = attempt(() => c(1)).value;
  eq(t, add1 ? [tryIt('', () => add1(2)(3)), tryIt('', () => add1(10, 20))] : null, [6, 31], 'A partial result can be reused', 'Reusing a partial call gave a wrong answer. Each call must make a new list of arguments, never change a shared one.');
  const join = mod.curry((a, b) => `${a}-${b}`);
  eq(t, tryIt('', () => join('x')('y')), 'x-y', 'It uses the length of any function (two parameters here)');
}
