export default async function check(ctx, t) {
  const { default: UserProfile } = await ctx.load();
  const { render, screen } = ctx.rtl;
  const names = { 1: 'Ann', 2: 'Ravi' };
  const calls = [];
  const loadUser = (id) => {
    calls.push(id);
    return new Promise((r) => setTimeout(() => r({ name: names[id] }), 10));
  };
  const view = render(<UserProfile userId={1} loadUser={loadUser} />);
  t.ok(screen.queryByText('Loading…'), 'It shows Loading… first');
  t.ok(await screen.findByText('Name: Ann'), 'It shows user 1');
  view.rerender(<UserProfile userId={2} loadUser={loadUser} />);
  const ravi = await screen.findByText('Name: Ravi', {}, { timeout: 500 }).catch(() => null);
  t.ok(ravi, 'Switching to user 2 loads user 2', 'After userId changed to 2 it still shows Ann. The effect only ran once: tell React it depends on userId.');
  view.rerender(<UserProfile userId={2} loadUser={loadUser} />);
  await ctx.sleep(30);
  t.equal(calls, [1, 2], 'It loads once per userId (not on every render)', calls.length > 2 ? `loadUser was called ${calls.length} times: ${calls.join(', ')}. List only what the effect reads, so an unrelated render does not load again.` : undefined);
}
