export default async function check(ctx, t) {
  const { EditableTitle } = await ctx.load('EditableTitle');
  const view = await ctx.render(EditableTitle);
  const focused = () => document.activeElement?.tagName.toLowerCase() ?? 'nothing';
  await view.click('button');
  t.equal(focused(), 'input', 'After Edit the input has the focus', `The focus is on <${focused()}>.`);
  const input = view.el('input');
  t.equal([input?.value, input?.selectionStart, input?.selectionEnd], ['My search', 0, 9], 'The old title is in it, and selected');
  if (!input) return;
  await view.type('input', 'Vue jobs in Pune');
  await view.key('input', 'Enter');
  t.equal(view.text('h1'), 'Vue jobs in Pune', 'Enter keeps the new title');
  t.equal(focused(), 'button', 'And the focus is back on Edit');
  await view.click('button');
  await view.type('input', 'Oops');
  await view.key('input', 'Escape');
  t.equal(view.text('h1'), 'Vue jobs in Pune', 'Escape keeps the old title');
  t.equal(focused(), 'button', 'With the focus on Edit again');
  await view.click('button');
  t.equal(view.value('input'), 'Vue jobs in Pune', 'The next Edit starts from the title, not from the dropped text');
}
