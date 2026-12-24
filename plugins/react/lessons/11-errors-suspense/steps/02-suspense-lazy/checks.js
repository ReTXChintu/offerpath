export default async function check(ctx, t) {
  globalThis.chartModuleLoaded = false;
  const { default: Dashboard } = await ctx.load();
  const { render, screen } = ctx.rtl;
  t.ok(!globalThis.chartModuleLoaded, 'Chart.js is not loaded before the click', 'Chart.js was loaded together with your code. Load it with lazy and a dynamic import instead of a static import at the top.');
  render(<Dashboard />);
  t.ok(!screen.queryByText(/^Chart:/), 'No chart before the click');
  await ctx.user.click(screen.getByRole('button', { name: 'Show chart' }));
  const loading = screen.queryByText('Loading chart…');
  t.ok(loading, 'Loading chart… shows while it loads', 'Nothing showed while the chart loaded. Wrap it in Suspense with the fallback "Loading chart…".');
  t.ok(await screen.findByText('Chart: 3 points'), 'Then the chart appears');
  t.ok(!screen.queryByText('Loading chart…'), 'The fallback goes away');
}
