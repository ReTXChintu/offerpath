export default async function check(ctx, t) {
  const anchors = await ctx.all('a');
  const noHref = anchors.filter((a) => !a.attrs.href);
  t.ok(anchors.length >= 5 && noHref.length === 0, 'Every link has an address', noHref.length ? `"${noHref[0].text}" has no href, so the Tab key skips it and it is not announced as a link.` : 'Keep all five links.');
  t.ok((await ctx.attr('nav a', 'href')) === '/jobs', '"Jobs" goes to /jobs', 'Point the Jobs link at /jobs.');

  const vague = ['click here', 'here', 'read more', 'more', 'link', 'this link', 'learn more'];
  const weak = anchors.filter((a) => vague.includes(lower(a.name).replace(/[.!]$/, '')));
  t.ok(weak.length === 0, 'No link is called "click here" or "read more"', weak.length ? `A link is still called "${weak[0].name}". In a list of links that says nothing.` : '');

  const name = async (href) => lower(await ctx.name(`a[href="${href}"]`));
  const guide = await name('/guide');
  const tips = await name('/tips');
  t.ok(/salary|guide/.test(guide), 'The salary guide link says "salary guide"', `The link to /guide is called "${guide}". Its own text should mention the salary guide.`);
  t.ok(/tips|interview/.test(tips), 'The tips link says what it opens', `The link to /tips is called "${tips}". Its own text should mention the interview tips.`);

  const names = anchors.map((a) => lower(a.name));
  t.ok(new Set(names).size === names.length && names.every(Boolean), 'Every link has its own text', 'Two links have the same text, or one has none.');

  const out = await ctx.el('a[target="_blank"]');
  t.ok(!!out && tokens(out.attrs.rel).includes('noopener'), 'The new-tab link has rel="noopener"', 'The link with target="_blank" needs noopener in its rel attribute.');
  t.ok(!!out && /new (tab|window)/.test(lower(out.name)), 'It says it opens a new tab', out ? `Its text is "${out.name}". Add that it opens in a new tab.` : 'Keep the link that opens in a new tab.');
  const order = await ctx.tabOrder();
  t.ok(order.filter((el) => el.tag === 'a').length === anchors.length, 'The Tab key reaches every link', 'The Tab key skips a link. A link is only focusable when it has an href.');
}
