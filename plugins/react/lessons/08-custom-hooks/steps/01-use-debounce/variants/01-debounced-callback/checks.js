export default async function check(ctx, t) {
  const { useDebouncedCallback } = await ctx.load();
  if (typeof useDebouncedCallback !== 'function') return t.fail('useDebouncedCallback is exported');
  const { render, act } = ctx.rtl;
  const calls = [];
  const identities = new Set();
  let api;
  function Probe({ tag }) {
    const save = useDebouncedCallback((text) => calls.push(`${tag}:${text}`), 150);
    identities.add(save);
    api = save;
    return null;
  }
  const view = render(<Probe tag="v1" />);
  for (const text of ['r', 're', 'rea', 'react']) {
    api(text);
    await act(() => ctx.sleep(10));
  }
  t.equal(calls, [], 'Nothing runs while the calls keep coming', calls.length ? 'fn ran at once. Start a timer and run fn only when it fires.' : undefined);
  view.rerender(<Probe tag="v2" />);
  await act(() => ctx.sleep(400));
  t.equal(calls, ['v2:react'], 'After a pause fn runs once, with the last arguments and the latest fn', calls.length > 1 ? 'fn ran more than once. Clear the previous timer on each call.' : undefined);
  t.equal(identities.size, 1, 'The returned function keeps its identity between renders', 'A new function was returned on a re-render. Keep it stable with useCallback (and keep the latest fn in a ref).');
  api('unmounted');
  view.unmount();
  await act(() => ctx.sleep(300));
  t.equal(calls, ['v2:react'], 'Unmounting cancels a pending call');
}
