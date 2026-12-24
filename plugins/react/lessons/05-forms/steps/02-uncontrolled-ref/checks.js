export default async function check(ctx, t) {
  const { default: QuickSearch } = await ctx.load();
  const { render, screen } = ctx.rtl;
  const searches = [];
  render(<QuickSearch onSearch={(q) => searches.push(q)} />);
  const input = screen.getByLabelText('Search');
  t.ok(!input.hasAttribute('value') || input.getAttribute('value') === '', 'The input is uncontrolled');
  let reloaded = false;
  document.addEventListener('submit', (e) => {
    if (!e.defaultPrevented) reloaded = true;
  });
  await ctx.user.type(input, '  react hooks {Enter}');
  t.ok(!reloaded, 'Submitting does not reload the page', 'Call preventDefault in the submit handler.');
  t.equal(searches, ['react hooks'], 'onSearch gets the trimmed text');
  t.equal(input.value, '', 'The input is cleared after a search');
  t.ok(document.activeElement === input, 'The input has focus again', 'After a search, call focus on the input through the ref.');
  await ctx.user.click(screen.getByRole('button', { name: 'Search' }));
  input.blur();
  await ctx.user.type(input, 'node{Enter}');
  t.equal(searches, ['react hooks', '', 'node'], 'Each submit sends what is in the input at that moment');
  t.ok(!/useState/.test(ctx.code), 'No state holds the text', 'This step is about uncontrolled inputs: read the value through the ref instead of keeping it in state.');
}
