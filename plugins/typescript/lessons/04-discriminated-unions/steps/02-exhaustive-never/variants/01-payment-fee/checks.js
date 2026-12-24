const LINE = "type PaymentMethod = 'card' | 'upi' | 'cash';";

export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['feeFor']);
  if (!mod) return;
  eq(t, [mod.feeFor('card'), mod.feeFor('upi'), mod.feeFor('cash')], [2, 0, 0], 'The three fees are right');
  const bad = attempt(() => mod.feeFor('bitcoin'));
  t.ok(bad.error instanceof Error, 'An unknown method from outside throws an Error', bad.error ? 'It threw, but not an Error object.' : `It returned ${show(bad.value)}. With assertNever, an unknown method should throw.`);
  const errors = await typeErrorsWith(ctx, LINE, "type PaymentMethod = 'card' | 'upi' | 'cash' | 'wallet';");
  if (errors === null) t.fail('A new method breaks the build', `Keep this line exactly as it was: ${LINE}`);
  else t.ok(errors.length > 0, 'A new method breaks the build', "When the checks add 'wallet' to PaymentMethod, your code still compiles. Pass the method to a function that takes never in the default branch.");
}
