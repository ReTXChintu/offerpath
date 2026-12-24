export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['formatValue']);
  if (!mod) return;
  const cases = [['  hi ', 'hi'], [3.14159, '3.14'], [true, 'yes'], [false, 'no'], [null, '-'], [0, '0.00'], ['', '']];
  for (const [input, want] of cases) {
    const r = attempt(() => mod.formatValue(input));
    if (r.error) t.fail(`formatValue(${show(input)}) is ${show(want)}`, `It threw: ${r.error.message}`);
    else eq(t, r.value, want, `formatValue(${show(input)}) is ${show(want)}`);
  }
}
