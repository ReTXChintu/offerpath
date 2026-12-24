function parses(t, schema, input, want, label) {
  const r = attempt(() => schema.parse(input));
  if (r.error) return t.fail(label, `It threw: ${r.error.message}`);
  return eq(t, r.value, want, label);
}

function refuses(t, schema, input, message, label) {
  const r = attempt(() => schema.parse(input));
  if (!r.error) return t.fail(label, `It returned ${show(r.value)}. It should throw Error('${message}').`);
  return eq(t, r.error.message, message, label);
}

export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['string', 'number', 'array']);
  if (!mod) return;
  const { string, number, array } = mod;
  parses(t, string(), 'hi', 'hi', "string() accepts 'hi'");
  refuses(t, string(), 42, 'Expected a string', 'string() refuses 42');
  parses(t, number(), 3, 3, 'number() accepts 3');
  refuses(t, number(), '3', 'Expected a number', "number() refuses '3'");
  refuses(t, number(), NaN, 'Expected a number', 'number() refuses NaN');
  parses(t, array(number()), [1, 2], [1, 2], 'array(number()) accepts [1, 2]');
  refuses(t, array(number()), 'nope', 'Expected an array', "array(number()) refuses 'nope'");
  refuses(t, array(number()), [1, 'two'], 'Expected a number', "array(number()) checks each element ([1, 'two'])");
  await typeTest(ctx, t, 'Infer reads the type back', `
const __a: Infer<Schema<number>> = 1;
// @ts-expect-error
const __b: Infer<Schema<number>> = 'x';
const __c: Infer<ReturnType<typeof string>> = 'ok';
const __d: number[] = array(number()).parse([]);
`, 'Infer<Schema<T>> should be T.');
}
