export default async function check(ctx, t) {
  const readable = async () => {
    for (const [selector, what] of [['h1', 'the heading'], ['.stat-label', 'a stat label'], ['.sidebar a:not([aria-current])', 'a menu link'], ['.topbar .btn', 'the button'], ['.panel p', 'the panel text']]) {
      const c = await ctx.contrast(selector);
      if (!c || c.ratio < 4.5) return `${what} is ${c ? c.ratio : '?'}:1 (${c?.color} on ${c?.background})`;
    }
    return null;
  };

  await ctx.setAttr('html', 'data-theme', 'light');
  const look = { page: rgb(await ctx.style('body', 'background-color')), card: rgb(await ctx.style('.stat', 'background-color')), text: rgb(await ctx.style('body', 'color')), button: rgb(await ctx.style('.topbar .btn', 'background-color')), border: rgb(await ctx.style('.stat', 'border-top-color')) };
  t.equal(look, { page: 'rgb(244,246,250)', card: 'rgb(255,255,255)', text: 'rgb(15,22,38)', button: 'rgb(31,79,216)', border: 'rgb(201,209,222)' }, 'With data-theme="light" the tokens take their light values', 'With data-theme="light" the page should use the light tokens from the task.');
  t.ok((await ctx.style('html', 'color-scheme')) === 'light', 'The light theme says color-scheme: light', 'Set color-scheme: light in the light theme, so scrollbars and form controls match.');
  const bad = await readable();
  t.ok(!bad, 'Every text reaches 4.5:1 in the light theme', bad ? `In the light theme ${bad}.` : '');

  await ctx.setAttr('html', 'data-theme', 'dark');
  t.ok(rgb(await ctx.style('body', 'background-color')) === 'rgb(15,19,27)' && !(await readable()), 'The dark theme is unchanged and readable');
  await ctx.setAttr('html', 'data-theme', null);

  const rules = mine(await ctx.rules());
  const focus = rules.filter((r) => /:focus-visible/.test(r.selector) && outlineOf(r).style === 'solid' && outlineOf(r).width >= 2);
  const mentions = (re) => focus.some((r) => /^\*?:focus-visible$/.test(r.selector.trim()) || re.test(r.selector));
  const covers = (tag) => mentions(tag === 'a' ? /(^|[\s>+~(,])a(?![\w-])/ : /(^|[\s>+~(,])button(?![\w-])|\.btn(?![\w-])/);
  t.ok(covers('a') && covers('button'), 'Links and buttons show a 2px solid outline on keyboard focus', 'Add a :focus-visible rule with a 2px solid outline that covers both a and button.');
  t.ok(!rules.some((r) => outlineOf(r).style === 'none'), 'Nothing removes the outline');

  const move = await ctx.style('.topbar .btn', ['transition-property', 'transition-duration']);
  const props = move['transition-property'].split(',').map((p) => p.trim()).sort();
  t.equal(props, ['filter', 'transform'], 'The button animates only transform and filter', `The button's transition animates: ${props.join(', ')}.`);
  t.ok(move['transition-duration'].split(',').every((d) => near(parseFloat(d) * (d.trim().endsWith('ms') ? 0.001 : 1), 0.15, 0.001)), 'In 150ms', `The durations are ${move['transition-duration']}.`);

  const reduced = rules.filter((r) => r.media.some((m) => /prefers-reduced-motion:\s*reduce/.test(m)));
  const off = (selector, property, values) => rulesFor(reduced, selector).some((r) => values.includes(r.declarations[property]));
  t.ok(off('.btn', 'transition-property', ['none']) || off('.btn', 'transition-duration', ['0s']), 'With reduced motion the button has no transition', 'Inside @media (prefers-reduced-motion: reduce), set the transition of .btn to none.');
  t.ok(off('.btn:hover', 'transform', ['none']), 'And it does not move on hover', 'Inside the same block, set the transform of .btn:hover to none.');
  await fits(ctx, t, PHONE);
}
