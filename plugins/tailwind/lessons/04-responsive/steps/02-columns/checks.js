export default async function check(ctx, t) {
  for (const [width, want] of [[375, 1], [767, 1], [768, 2], [1023, 2], [1024, 3], [1280, 3]]) {
    const got = columns(await ctx.boxes('#grid > article', { width }));
    t.ok(got === want, `${plural(want, 'column')} at ${width} px`, `At ${width} px there ${got === 1 ? 'is' : 'are'} ${plural(got, 'column')}, not ${want}.`);
  }
  const pad = async (width) => px(await ctx.style('#page', 'padding-left', { width }));
  t.ok(near(await pad(375), 16) && near(await pad(768), 32), 'Page padding: 1rem, then 2rem from 768 px', `It is ${await pad(375)}px at 375 px and ${await pad(768)}px at 768 px.`);
  const size = async (width) => px(await ctx.style('#title', 'font-size', { width }));
  t.ok(near(await size(375), 24) && near(await size(768), 36), 'Title: 1.5rem, then 2.25rem from 768 px', `It is ${await size(375)}px at 375 px and ${await size(768)}px at 768 px.`);
  const ratio = async (width) => {
    const b = await ctx.boxes('#grid > article', { width });
    return b[0].width / b[1].width;
  };
  t.ok((await ratio(1280)) > 1.9 && near(await ratio(768), 1, 0.1), 'The first card is two columns wide where there are three', 'The first card should span two columns from 1024 px up, and one below that.');
  await fits(ctx, t, PHONE);
  utilitiesOnly(ctx, t);
}
