export default async function check(ctx, t) {
  const { default: Countdown } = await ctx.load();
  const { render, screen, act } = ctx.rtl;
  render(<Countdown from={5} every={15} />);
  t.equal(screen.getByText(/^Left:/).textContent, 'Left: 5', 'It starts at from');
  await act(() => ctx.sleep(250));
  const text = screen.getByText(/^Left:/).textContent;
  t.equal(text, 'Left: 0', 'It counts down to 0 and stops there', text === 'Left: 4' ? 'It stopped at 4: the interval callback still sees left = 5 from the first render. Use an updater function.' : undefined);
}
