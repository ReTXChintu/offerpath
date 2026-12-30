export default async function check(ctx, t) {
  t.ok((await ctx.count('nav[role], button[role]')) === 0, 'No role repeats what the element already is', 'A <nav> is already a navigation and a <button> already a button. Remove those role attributes.');

  const menu = await ctx.el('#menu');
  t.ok(!!menu && /^menu$/i.test(menu.name), 'The menu button is called "Menu"', menu ? `A screen reader says "${menu.name}, button".` : 'Keep the button with id="menu".');
  t.ok(!!menu && menu.attrs['aria-expanded'] === 'false', 'It says the menu is closed', 'Tell assistive technology that the menu is closed with aria-expanded="false".');

  const current = await ctx.all('[aria-current]');
  t.ok(current.length === 1 && current[0].text === 'Jobs' && current[0].attrs['aria-current'] === 'page', '"Jobs" is marked as the current page', current.length ? 'Only the Jobs link is the current page, with aria-current="page".' : 'A class is invisible to a screen reader. Mark the Jobs link as the current page.');

  const outline = await ctx.outline();
  t.ok(outline.length === 1 && outline[0].tag === 'h1' && outline[0].text === 'Frontend jobs', '"Frontend jobs" is a real <h1>', outline.length && outline[0].tag !== 'h1' ? 'role="heading" without a level is announced as level 2, and is not found by tools that look for <h1>. Use the element.' : 'Make "Frontend jobs" the page\'s <h1>.');

  const apply = await ctx.el('#apply');
  t.ok(!!apply && apply.name === 'Apply now', 'The Apply button is called by its visible text', apply ? `It shows "${apply.text}" but is announced as "${apply.name}". Remove the aria-label.` : 'Keep the button with id="apply".');

  const help = await ctx.el('#help');
  t.ok(!!help && help.exposed && help.tabbable, 'The Help link is not hidden from screen readers', 'The Tab key stops on the Help link, but aria-hidden says it is not there. Remove aria-hidden.');
  t.ok((await ctx.name('nav')) === 'Main', 'The navigation keeps its name "Main"', 'Keep aria-label="Main" on the <nav>: that is ARIA used well.');
}
