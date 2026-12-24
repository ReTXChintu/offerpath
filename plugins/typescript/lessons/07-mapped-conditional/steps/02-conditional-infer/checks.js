export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  await typeTest(ctx, t, 'ElementOf<string[]> is string', `
const __e: ElementOf<string[]> = 'a';
// @ts-expect-error
const __f: ElementOf<string[]> = 1;
`, 'ElementOf should take the element type out of the array.');
  await typeTest(ctx, t, 'ElementOf<number> is never', `
// @ts-expect-error
const __g: ElementOf<number> = 1;
`, 'For a type that is not an array, ElementOf should be never.');
  await typeTest(ctx, t, 'Unwrap<Promise<number>> is number', `
const __u: Unwrap<Promise<number>> = 1;
// @ts-expect-error
const __v: Unwrap<Promise<number>> = 'x';
`, 'Unwrap should take the value out of the Promise.');
  await typeTest(ctx, t, 'Unwrap<string> is string', `
const __w: Unwrap<string> = 'x';
// @ts-expect-error
const __x: Unwrap<string> = 1;
`);
}
