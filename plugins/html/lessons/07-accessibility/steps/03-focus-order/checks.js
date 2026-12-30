export default async function check(ctx, t) {
  const indexes = (await ctx.attrs('[tabindex]', 'tabindex')).map(Number);
  const positive = indexes.filter((n) => n > 0);
  t.ok(positive.length === 0, 'No element has a positive tabindex', `${plural(positive.length, 'element still has', 'elements still have')} a positive tabindex (${positive.join(', ')}). Remove them all: the DOM order is the Tab order.`);

  const order = await ctx.tabOrder();
  const first = order[0];
  t.ok(!!first && first.tag === 'a' && /skip to main content/i.test(first.name), 'The first Tab stop is "Skip to main content"', first ? `The first Tab stop is "${first.name}". Put the skip link before everything else in the body.` : 'Nothing on the page can be focused.');
  const target = first && first.attrs.href && first.attrs.href.startsWith('#') ? first.attrs.href.slice(1) : null;
  const main = await ctx.el('main');
  t.ok(!!target && !!main && main.id === target, 'It points at the <main> element', target ? `The skip link goes to "#${target}", but the <main> element's id is "${main ? main.id : ''}".` : 'The skip link needs an address that starts with # and names the id of <main>.');
  t.ok(!!main && main.attrs.tabindex === '-1', 'The <main> element can take the focus from code', 'Give <main> tabindex="-1", so the focus really moves there when the skip link is used.');

  const card = await ctx.el('#card');
  t.ok(!!card && !card.tabbable, 'The job card is not a Tab stop', 'The card is not a control: remove its tabindex. The link inside it is the Tab stop.');

  const rest = order.slice(1).map((el) => el.id);
  t.equal(rest, ['home', 'jobs', 'saved', 'search', 'go', 'view'], 'After it, the focus follows the page from top to bottom', `The Tab order is now: ${order.map((el) => el.name || el.tag).join(' → ')}.`);
}
