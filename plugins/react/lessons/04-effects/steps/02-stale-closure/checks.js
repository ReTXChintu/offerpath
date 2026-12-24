export default async function check(ctx, t) {
  const { default: Stopwatch } = await ctx.load();
  const { render, screen, act } = ctx.rtl;
  let made = 0;
  const realSet = globalThis.setInterval;
  globalThis.setInterval = (...a) => {
    made += 1;
    return realSet(...a);
  };
  try {
    render(<Stopwatch every={15} />);
    await act(() => ctx.sleep(160));
    const n = Number(/Seconds: (\d+)/.exec(screen.getByText(/^Seconds:/).textContent)?.[1]);
    t.ok(n >= 4, 'The seconds keep going up', n === 1 ? 'It stopped at 1: the interval callback still sees seconds = 0 from the first render. Use an updater function.' : `After about 10 intervals it shows ${n}.`);
    t.ok(made <= 2, 'One interval, not a new one every tick', `${made} intervals were started. Fix it with an updater function instead of restarting the effect on every tick.`);
  } finally {
    globalThis.setInterval = realSet;
  }
}
