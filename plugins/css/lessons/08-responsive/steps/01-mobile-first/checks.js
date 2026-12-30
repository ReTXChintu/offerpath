export default async function check(ctx, t) {
  const expected = [[375, 1], [767, 1], [768, 2], [1023, 2], [1024, 3], [1280, 3]];
  for (const [width, want] of expected) {
    const got = columns(await ctx.boxes('.card', { width }));
    t.ok(got === want, `${plural(want, 'column')} at ${width} px`, `At ${width} px there ${got === 1 ? 'is' : 'are'} ${plural(got, 'column')}, not ${want}.`);
  }
  const padding = async (width) => ctx.style('.page', 'padding-left', { width });
  t.ok((await padding(375)) === '16px' && (await padding(768)) === '32px' && (await padding(1280)) === '32px', '16px of page padding on a phone, 32px from 768 px', `The page padding is ${await padding(375)} at 375 px and ${await padding(768)} at 768 px.`);

  const rules = mine(await ctx.rules());
  const queries = [...new Set(rules.flatMap((r) => r.media))];
  t.ok(queries.length >= 2 && queries.every((q) => /min-width/.test(q) && !/max-width/.test(q)), 'Only min-width media queries', queries.length ? `The media queries are: ${queries.join(', ')}. Mobile first uses min-width only.` : 'Add the two min-width media queries.');
  const base = rulesFor(rules.filter((r) => !r.media.length), '.grid')[0];
  t.ok(!!base && !/repeat\(3|1fr 1fr 1fr/.test(base.text), 'The base rule is the phone layout', 'The rule outside the media queries still describes three columns. The base is the phone.');
}
