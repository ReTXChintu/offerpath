import { runInNewContext } from 'node:vm';

export default async function check(ctx, t) {
  const mod = await ctx.load(['renderProfile']);
  if (!mod) return;
  const base = { name: 'Asha', website: 'https://asha.example.test/me?a=1&b=2', bio: 'I build things.' };
  const render = (over) => {
    const profile = { ...base, ...over };
    const page = ctx.page(mod.renderProfile(profile));
    // The page's own script is the one that sets window.profile; everything else was injected.
    const own = page.scripts.filter((s) => s.kind === 'inline' && /window\.profile\s*=/.test(s.code));
    return { profile, page, own, injected: page.scripts.filter((s) => s !== own[0]) };
  };
  const kept = ({ own }) => {
    const window = {};
    try {
      runInNewContext(own[0]?.code ?? '', { window }, { timeout: 200 });
    } catch {
      return null;
    }
    return window.profile ? JSON.parse(JSON.stringify(window.profile)) : null;
  };
  const clean = (label, over, why) => {
    const r = render(over);
    const found = r.injected[0];
    t.ok(!found, label, `A browser would run ${found?.kind}: ${ctx.show(found?.code)}. ${why ?? ''}`.trim());
    return r;
  };

  const normal = render({});
  t.equal([normal.page.find('h1')[0]?.text, normal.page.find('p')[0]?.text, normal.page.find('a')[0]?.attrs.href], [base.name, base.bio, base.website], 'A normal profile looks as before');
  t.equal(kept(normal), base, 'window.profile still holds the three values');

  const tom = render({ name: 'Tom & <b>Jerry</b>', bio: 'I "love" <3 & 5 > 4, it’s &amp; fine' });
  t.equal([tom.page.find('h1')[0]?.text, tom.page.find('p')[0]?.text, tom.page.find('b').length], [tom.profile.name, tom.profile.bio, 0], 'Tom & <b>Jerry</b> sees exactly what he typed', 'The text was changed, or a part of it became a tag.');
  clean('Text: a tag in the bio stays text', { bio: 'hi <img src=x onerror="alert(1)">' });
  clean('Text: also <SCRIPT> in capitals', { bio: '<SCRIPT>alert(1)</SCRIPT><scr<script>ipt>alert(1)</script>' }, 'Taking out bad words is a game you lose.');
  const quoted = clean('Attribute: a quote in the name doesn’t end the title', { name: 'x" onmouseover="alert(1)' });
  t.equal(quoted.page.find('h1')[0]?.attrs, { title: 'x" onmouseover="alert(1)' }, 'The title attribute holds the whole name');
  const links = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'not an address'];
  const targets = links.map((website) => render({ website }).page.find('a')[0]?.attrs.href);
  t.equal(targets, links.map(() => '#'), 'Link: anything that isn’t http or https becomes #', `One of them came through: ${ctx.show(targets.find((h) => h !== '#'))}.`);
  clean('Link: a quote in the address doesn’t end the attribute', { website: 'https://x.test/" onclick="alert(1)' });
  const ended = clean('Script: </script> in a value doesn’t end the script', { bio: '</script><script>alert(1)</script>' }, 'The HTML parser looks for </script> first, and doesn’t know about JavaScript strings.');
  const comment = render({ name: '<!--<script>', bio: 'a \u2028 b \\u003c c' });
  t.equal([kept(ended), kept(comment)], [ended.profile, comment.profile], 'And window.profile still has the original texts, also <!--<script>', 'The script of the page is broken, or a text in it was changed.');
}
