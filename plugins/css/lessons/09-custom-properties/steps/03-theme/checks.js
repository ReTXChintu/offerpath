export default async function check(ctx, t) {
  const LIGHT = { '--bg': '#f4f6fa', '--surface': '#ffffff', '--text': '#0f1626', '--muted': '#465166', '--accent': '#1f4fd8', '--on-accent': '#ffffff' };
  const colours = async () => ({
    page: rgb(await ctx.style('body', 'background-color')),
    card: rgb(await ctx.style('.card', 'background-color')),
    text: rgb(await ctx.style('body', 'color')),
    button: rgb(await ctx.style('.btn', 'background-color')),
  });
  const readable = async (theme) => {
    for (const [selector, what] of [['.card h1', 'the heading'], ['.meta', 'the secondary text'], ['.link', 'the link'], ['.btn', 'the button']]) {
      const c = await ctx.contrast(selector);
      if (!c || c.ratio < 4.5) return `In the ${theme} theme ${what} is ${c ? c.ratio : '?'}:1 (${c?.color} on ${c?.background}).`;
    }
    return null;
  };

  // An explicit dark choice: the default tokens.
  await ctx.setAttr('html', 'data-theme', 'dark');
  t.equal(await colours(), { page: 'rgb(15,19,27)', card: 'rgb(23,28,39)', text: 'rgb(230,233,239)', button: 'rgb(120,150,248)' }, 'With data-theme="dark" the page is dark', 'With data-theme="dark" the page must keep the dark tokens.');
  t.ok((await ctx.style('html', 'color-scheme')) === 'dark', 'The dark theme says color-scheme: dark', `color-scheme on the root is "${await ctx.style('html', 'color-scheme')}". Set it to dark in the default block, so scrollbars and form controls match.`);

  // The user picks light.
  await ctx.setAttr('html', 'data-theme', 'light');
  t.equal(await colours(), { page: 'rgb(244,246,250)', card: 'rgb(255,255,255)', text: 'rgb(15,22,38)', button: 'rgb(31,79,216)' }, 'With data-theme="light" the page is light', 'With data-theme="light" the tokens should take the light values from the table.');
  t.ok((await ctx.style('html', 'color-scheme')) === 'light', 'The light theme says color-scheme: light', `With data-theme="light", color-scheme on the root is "${await ctx.style('html', 'color-scheme')}".`);
  const bad = await readable('light');
  t.ok(!bad, 'Every text reaches 4.5:1 in the light theme', bad ?? '');
  await ctx.setAttr('html', 'data-theme', null);

  // The system's preference, read from the style sheet (a check cannot change the system's setting).
  const rules = mine(await ctx.rules());
  const system = rules.filter((r) => r.media.some((m) => /prefers-color-scheme:\s*light/.test(m)));
  const tokens = system.find((r) => Object.keys(LIGHT).every((name) => lower(r.declarations[name]) === LIGHT[name]));
  t.ok(!!tokens, 'The light tokens are also set for prefers-color-scheme: light', system.length ? 'The rule inside the media query should set all six tokens to their light values.' : 'Add @media (prefers-color-scheme: light) with the light tokens.');
  t.ok(!!tokens && /:not\(\[data-theme\]\)/.test(tokens.selector.replace(/\s+/g, '')), 'The system preference only applies when no theme was chosen', tokens ? `The selector inside the media query is "${tokens.selector}". With data-theme="dark" on the root it must not match.` : '');
  t.ok(!!tokens && tokens.declarations['color-scheme'] === 'light', 'It sets color-scheme: light there too');

  const body = rulesFor(rules, 'body')[0];
  t.ok(!!body && /var\(--bg\)/.test(body.text) && /var\(--text\)/.test(body.text), 'The components still use the tokens', 'Leave the components as they are: only the tokens change.');
}
