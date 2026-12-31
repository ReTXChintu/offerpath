export default async function check(ctx, t) {
  const order = await ctx.tabOrder();
  const buttons = order.filter((el) => el.role === 'button');
  t.ok(buttons.length === 3, 'The Tab key stops on three buttons', `The Tab key stops on ${plural(buttons.length, 'button')}. Apply, the star and Remove should all be reachable.`);

  const clickable = await ctx.all('[onclick]');
  const dead = clickable.filter((el) => !el.tabbable);
  t.ok(dead.length === 0, 'Nothing with a click handler is out of the keyboard\'s reach', dead.length ? `The <${dead[0].tag}> "${dead[0].text}" has a click handler but cannot be focused.` : '');
  t.ok(clickable.length === 3 && clickable.every((el) => el.tag === 'button'), 'The three actions are <button> elements', 'Use real <button> elements, and keep their onclick attributes. A div with role="button" still does not react to Enter or Space.');

  const names = buttons.map((b) => b.name);
  t.ok(names.includes('Apply'), 'One button is called "Apply"', 'Keep the text of the Apply button.');
  t.ok(names.some((n) => /save/i.test(n)), 'The star is called "Save job"', `A screen reader reads the star as "${names.find((n) => !/apply|remove/i.test(n)) ?? '★'}". Give it a name that says what it does.`);
  t.ok((await ctx.text('button[aria-label]')) === '★', 'It still shows only the star', 'Keep the ★ as the button\'s visible content and add the name as an attribute.');
  t.ok(names.includes('Remove') && (await ctx.count('a[href="#"]')) === 0, '"Remove" is a button, not a link to #', 'Remove does something on this page: it is a button. A link to "#" jumps to the top of the page.');
}
