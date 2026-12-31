export default async function check(ctx, t) {
  const navItems = await ctx.all('nav ul > li');
  t.ok(navItems.length === 3 && navItems.every((li) => li.children.includes('a')), 'The navigation is a list of three links', `The <nav> has ${plural(navItems.length, 'list item')} in a <ul>. Put each of the three links in its own <li>.`);
  const strays = await ctx.all('ul > :not(li), ol > :not(li)');
  t.ok(strays.length === 0, 'Only list items sit directly inside the lists', strays.length ? `A <${strays[0].tag}> sits directly inside a list. Only <li> may.` : '');
  t.ok(!/\|/.test(await ctx.text('nav')), 'No typed separators between the links', 'Remove the "|" characters: spacing between links is CSS\'s job.');

  const steps = await ctx.texts('main ol > li');
  t.ok(steps.length === 3, 'The steps are an ordered list of three', `The page has ${plural(steps.length, 'step')} in an <ol>. "How to apply" has three steps, in order.`);
  t.ok(steps.length > 0 && steps.every((s) => !/^\d+[.)]/.test(s)), 'The numbers come from the list, not from the text', 'Remove the typed "1.", "2.", "3.": an <ol> numbers its items itself.');
  t.ok((await ctx.count('main br')) === 0, 'No <br> to fake a list', 'The <br> elements can go: each step is its own list item.');

  const terms = await ctx.texts('dl > dt');
  const values = await ctx.texts('dl > dd');
  t.equal(terms, ['Location', 'Salary', 'Type'], 'The job details are three terms', `The terms are now: ${terms.length ? quoted(terms) : 'none'}. Use Location, Salary and Type, without the colons.`);
  t.ok(values.length === 3 && values[0] === 'Remote', 'Each term has its value', `The description list has ${plural(values.length, 'value')}. Each term needs one <dd>.`);
}
