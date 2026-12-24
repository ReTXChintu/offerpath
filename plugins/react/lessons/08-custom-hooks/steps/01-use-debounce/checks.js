export default async function check(ctx, t) {
  const { useDebounce } = await ctx.load();
  if (typeof useDebounce !== 'function') return t.fail('useDebounce is exported', 'Export a function named useDebounce.');
  const { render, screen, act } = ctx.rtl;
  const seen = [];
  function Probe({ value }) {
    const d = useDebounce(value, 150);
    if (seen[seen.length - 1] !== d) seen.push(d);
    return <p>Debounced: {d}</p>;
  }
  const text = () => screen.getByText(/^Debounced:/).textContent;
  const view = render(<Probe value="" />);
  for (const v of ['r', 're', 'rea', 'reac', 'react']) {
    view.rerender(<Probe value={v} />);
    await act(() => ctx.sleep(10));
  }
  t.equal(text(), 'Debounced: ', 'While typing, the old value stays', text() === 'Debounced: react' ? 'The new value came through at once. Wait for the delay with a timer before updating.' : undefined);
  await act(() => ctx.sleep(400));
  t.equal(text(), 'Debounced: react', 'After a pause it shows the last value');
  t.equal(seen, ['', 'react'], 'Values typed in between never show up', 'In-between values came through. Clear the previous timer in the effect’s cleanup, so each change cancels it.');
  view.rerender(<Probe value="react hooks" />);
  view.unmount();
  await act(() => ctx.sleep(300));
  t.equal(seen[seen.length - 1], 'react', 'Unmounting cancels the pending update');
}
