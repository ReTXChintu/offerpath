export default async function check(ctx, t) {
  const { search } = await ctx.load(['search']);
  const { productMappings } = ctx.data;
  const english = { type: 'text', analyzer: 'english' };
  await ctx.products({ mappings: { ...productMappings, properties: { ...productMappings.properties, name: english, description: english } } });
  const find = (text) => ctx.call(`search for "${text}"`, () => search(ctx.client, text));
  const same = async (text, want, label, why) => {
    const got = await find(text);
    t.ok(Array.isArray(got) && [...got].sort().join() === [...want].sort().join(), label, `"${text}" found ${ctx.show(got)}, wanted ${ctx.show(want)}. ${why}`);
  };
  await same('mechanical keyboard', ['kb-01'], 'Two words in the name', 'Both words must be there.');
  await same('wireless pocket', ['kb-03'], 'One word in the name, the other in the description', 'The words may be in different fields.');
  await same('wrist mouse', ['ms-03'], 'And the other way round', 'The words may be in different fields.');
  await same('wireless chair', [], 'With two words, both must be found', 'A product with only one of them is no hit.');
  await same('stand', ['st-01', 'st-02'], 'One word', 'One word must be found.');
  await same('wireless compact purple keyboard', ['kb-03'], 'With four words, one may be missing', 'Nothing is purple, but the other three words fit.');
  await same('purple wireless chair', [], 'But not two', 'Of three words, two must be found.');
}
