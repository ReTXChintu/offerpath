export default async function check(ctx, t) {
  const outline = await ctx.outline();
  const shown = outline.map((h) => `h${h.level} ${h.text}`).join(', ');
  const h1 = outline.filter((h) => h.level === 1);
  t.ok(h1.length === 1 && h1[0].text === 'Asha Verma', 'One h1: the name', h1.length === 1 ? `The h1 says "${h1[0].text}". The page is about Asha Verma.` : `The page has ${plural(h1.length, 'level 1 heading')}. Only the name is the page's topic.`);
  t.ok(!outline.some((h) => h.text === 'Full-stack developer'), 'The tagline is plain text, not a heading', '"Full-stack developer" is still a heading. Make it a paragraph.');

  let skipped = null;
  for (let i = 1; i < outline.length; i++) {
    if (outline[i].level > outline[i - 1].level + 1) skipped ??= `"${outline[i].text}" is level ${outline[i].level} right after level ${outline[i - 1].level}`;
  }
  t.ok(outline.length > 0 && !skipped, 'No heading level is skipped', skipped ? `${skipped}. Go down one level at a time.` : 'The page has no headings.');

  const level = (text) => outline.find((h) => h.text === text)?.level ?? null;
  t.ok(level('Experience') === 2 && level('Skills') === 2, 'Experience and Skills are level 2', level('Skills') === null ? '"Skills" is not a heading yet: a bold div says nothing to a screen reader.' : `Experience is level ${level('Experience')} and Skills is level ${level('Skills')}. Both are sections of the page, one level under the name.`);
  t.ok(level('Acme Labs') === 3 && level('Northwind') === 3, 'The companies are level 3, under Experience', `Acme Labs is level ${level('Acme Labs')} and Northwind is level ${level('Northwind')}. They sit one level under Experience.`);
  t.equal(outline.map((h) => `${h.level} ${h.text}`), ['1 Asha Verma', '2 Experience', '3 Acme Labs', '3 Northwind', '2 Skills'], 'The outline reads: name, Experience (two companies), Skills', `The outline is now: ${shown || 'empty'}.`);
}
