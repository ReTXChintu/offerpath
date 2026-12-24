export default async function check(ctx, t) {
  const { default: Ticker } = await ctx.load();
  const { render, screen, waitFor } = ctx.rtl;
  const live = new Set();
  const realSet = globalThis.setInterval;
  const realClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, ms, ...a) => {
    const id = realSet(fn, ms, ...a);
    live.add(id);
    return id;
  };
  globalThis.clearInterval = (id) => {
    live.delete(id);
    return realClear(id);
  };
  try {
    const view = render(<Ticker every={15} />);
    await waitFor(() => {
      if (!/Ticks: [3-9]/.test(screen.getByText(/^Ticks:/).textContent)) throw new Error('not yet');
    }, { timeout: 2000 });
    t.pass('It ticks');
    t.equal(live.size, 1, 'Exactly one interval runs while it is on screen');
    view.rerender(<Ticker every={10} />);
    t.equal(live.size, 1, 'Changing "every" replaces the interval (no second one)', `${live.size} intervals are running after "every" changed. The old one must be cleared before the effect runs again.`);
    view.unmount();
    t.equal(live.size, 0, 'Unmounting stops the interval', `${live.size} interval(s) still running after the Ticker left the screen. Return a cleanup that clears it.`);
  } finally {
    for (const id of live) realClear(id);
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
  }
}
