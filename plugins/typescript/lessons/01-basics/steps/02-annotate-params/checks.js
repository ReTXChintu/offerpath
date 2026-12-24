export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['formatPrice']);
  if (!mod) return;
  eq(t, mod.formatPrice(12.5, 'EUR'), '12.50 EUR', "formatPrice(12.5, 'EUR') is '12.50 EUR'");
  eq(t, mod.formatPrice(3, 'INR', 0), '3 INR', "formatPrice(3, 'INR', 0) is '3 INR'");
  await typeTest(ctx, t, 'A string amount is a type error', `
// @ts-expect-error
formatPrice('12', 'EUR');
`, '`amount` should only accept numbers.');
  await typeTest(ctx, t, 'Only EUR, USD and INR are allowed', `
const __ok: string = formatPrice(1, 'USD');
// @ts-expect-error
formatPrice(1, 'GBP');
`, '`currency` should be a union of the three codes, not any string.');
}
