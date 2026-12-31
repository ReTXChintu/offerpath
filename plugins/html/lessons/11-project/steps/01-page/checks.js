export default async function check(ctx, t) {
  const doc = await ctx.doc();
  t.ok(doc.doctype === 'html', 'The page starts with the HTML doctype', 'Add <!doctype html> at the top.');
  t.ok(/^en\b/i.test(doc.lang), 'The page says it is in English', 'Set the language on the html element.');
  const first = await ctx.el('head > :first-child');
  t.ok(!!first && first.tag === 'meta' && lower(first.attrs.charset) === 'utf-8', 'UTF-8 comes first in the head', 'Make <meta charset="utf-8"> the first element of the head.');
  t.ok(/width\s*=\s*device-width/.test(lower(await ctx.attr('meta[name="viewport"]', 'content'))), 'The viewport uses the device width', 'Add the viewport meta.');
  t.ok(/apply/i.test(doc.title) && /full-stack developer/i.test(doc.title), 'The title says what the page is for', `The title is "${doc.title}". It should contain "Apply" and "Full-stack developer".`);

  const marks = await ctx.landmarks();
  const count = (role) => withRole(marks, role).length;
  t.ok(count('banner') === 1 && count('main') === 1 && count('contentinfo') === 1, 'A banner, one main area and a footer', `A screen reader finds ${count('banner')} banner, ${count('main')} main and ${count('contentinfo')} footer landmarks. It should find one of each.`);
  const outline = await ctx.outline();
  t.ok(outline.filter((h) => h.level === 1).length === 1 && outline[0]?.text === 'Apply: Full-stack developer', 'One h1: "Apply: Full-stack developer"', 'Make "Apply: Full-stack developer" the page\'s only <h1>.');
  t.ok((await ctx.count('main form')) === 1, 'The form is inside the main area', 'Keep the form inside <main>.');

  const groups = (await ctx.all('form fieldset')).map((g) => g.name);
  t.equal(groups, ['Your details', 'The role'], 'Two fieldsets: "Your details" and "The role"', `The form's groups are now: ${groups.length ? quoted(groups) : 'none'}. Each group is a <fieldset> whose <legend> is its title.`);
}
